// Допоміжний код датчика «Світло»: графік відключень (Yasno), журнал відключень.
#pragma once
#include "esphome.h"
#include "esphome/components/web_server_base/web_server_base.h"
#include <cstring>
#include <array>
#include <string>

namespace sv {

// ---------- пароль сторінки ----------
// Порожній пароль — сторінка відкрита. Інакше браузер питає логін admin і цей пароль.
inline void web_lock(const std::string &pass) {
  static char buf[40];
  auto *b = esphome::web_server_base::global_web_server_base;
  if (b == nullptr) return;
  if (pass.empty()) { b->set_auth_username(nullptr); return; }
  strlcpy(buf, pass.c_str(), sizeof(buf));
  b->set_auth_password(buf);
  b->set_auth_username("admin");
}

// ---------- графік відключень ----------
struct Day {
  int date = 0;              // РРРРММДД
  uint8_t n = 0;             // кількість вікон відключень
  uint16_t s[8], e[8];       // початок / кінець, хвилини від півночі
  std::string status;        // ScheduleApplies / WaitingForSchedule / EmergencyShutdowns ...
};
struct Sched {
  Day d[2];                  // сьогодні, завтра (за версією сервера)
  bool ok = false;
  uint32_t fetched_ms = 0;
  bool dirty = true;         // налаштування змінились — перечитати
  bool failed = false;
};
inline Sched &sched() { static Sched s; return s; }

// індекс у списку «Графік: регіон» → регіон / оператор Yasno
inline bool region_ids(const std::string &opt, int &region, int &dso) {
  if (opt.rfind("Київ", 0) == 0) { region = 25; dso = 902; return true; }
  if (opt.find("ДнЕМ") != std::string::npos) { region = 3; dso = 301; return true; }
  if (opt.find("ЦЕК") != std::string::npos) { region = 3; dso = 303; return true; }
  return false;
}

inline void parse_day(JsonObject o, Day &d) {
  d.n = 0; d.date = 0; d.status = o["status"] | "";
  const char *dt = o["date"] | "";
  int y = 0, m = 0, dd = 0;
  if (sscanf(dt, "%d-%d-%d", &y, &m, &dd) == 3) d.date = y * 10000 + m * 100 + dd;
  JsonArray slots = o["slots"];
  for (JsonObject sl : slots) {
    const char *type = sl["type"] | "";
    if (strcmp(type, "Definite") != 0) continue;
    int s = sl["start"] | 0, e = sl["end"] | 0;
    if (d.n > 0 && d.e[d.n - 1] == s) { d.e[d.n - 1] = e; continue; }   // склеїти сусідні
    if (d.n < 8) { d.s[d.n] = s; d.e[d.n] = e; d.n++; }
  }
}

// Відповідь сервера ~30 КБ на всі черги — читаємо потоком і вирізаємо лише свою чергу.
inline bool fetch(esphome::http_request::HttpRequestComponent *http, const std::string &region_opt, std::string group) {
  Sched &S = sched();
  S.fetched_ms = millis(); S.dirty = false;
  int region, dso;
  while (!group.empty() && group.back() == ' ') group.pop_back();
  if (!region_ids(region_opt, region, dso) || group.empty()) { S.ok = false; S.failed = false; return false; }
  char url[160];
  snprintf(url, sizeof(url), "https://app.yasno.ua/api/blackout-service/public/shutdowns/regions/%d/dsos/%d/planned-outages", region, dso);
  auto c = http->get(std::string(url));
  if (c == nullptr) { S.failed = true; return false; }
  if (c->status_code != 200) { ESP_LOGW("svitlo", "Графік: HTTP %d", c->status_code); c->end(); S.failed = true; return false; }
  const std::string key = "\"" + group + "\":";
  std::string buf; buf.reserve(2048);
  bool found = false, done = false;
  uint8_t chunk[512];
  uint32_t last = millis();
  while (!done) {
    int r = c->read(chunk, sizeof(chunk));
    App.feed_wdt(); yield();
    auto res = esphome::http_request::http_read_loop_result(r, last, 8000, c->is_read_complete());
    if (res == esphome::http_request::HttpReadLoopResult::RETRY) continue;
    if (res != esphome::http_request::HttpReadLoopResult::DATA) break;
    buf.append((const char *) chunk, r);
    if (!found) {
      size_t p = buf.find(key);
      if (p != std::string::npos) { found = true; buf.erase(0, p); }
      else if (buf.size() > key.size()) buf.erase(0, buf.size() - key.size());
    }
    if (found) {
      size_t q = buf.find(",\"updatedOn\"");
      if (q != std::string::npos) { buf.erase(q); done = true; }
      else if (buf.size() > 6000) break;
    }
  }
  c->end();
  if (!done) { ESP_LOGW("svitlo", "Графік: чергу «%s» не знайдено", group.c_str()); S.ok = false; S.failed = true; return false; }
  std::string js = "{" + buf + "}}";
  bool ok = esphome::json::parse_json(js, [&](JsonObject root) -> bool {
    JsonObject g = root[group];
    if (g.isNull()) return false;
    parse_day(g["today"], S.d[0]);
    parse_day(g["tomorrow"], S.d[1]);
    return true;
  });
  S.ok = ok; S.failed = !ok;
  ESP_LOGI("svitlo", "Графік: черга %s, сьогодні %d вікон, завтра %d", group.c_str(), S.d[0].n, S.d[1].n);
  return ok;
}

// Рядок для сторінки: "20261212|ScheduleApplies|330-540,810-1200|20261213|WaitingForSchedule|"
inline std::string text() {
  Sched &S = sched();
  if (!S.ok) return S.failed ? "err" : "";
  std::string out;
  for (int i = 0; i < 2; i++) {
    char b[24];
    snprintf(b, sizeof(b), "%d|", S.d[i].date); out += b; out += S.d[i].status + "|";
    for (int k = 0; k < S.d[i].n; k++) { snprintf(b, sizeof(b), "%s%d-%d", k ? "," : "", S.d[i].s[k], S.d[i].e[k]); out += b; }
    if (i == 0) out += "|";
  }
  return out;
}

inline int ymd(const esphome::ESPTime &t) { return t.year * 10000 + t.month * 100 + t.day_of_month; }

// Найближче відключення за графіком. start/end — хвилини від сьогоднішньої півночі (може бути > 1440).
// Повертає false, якщо графіка немає або попереду нічого.
inline bool next_outage(const esphome::ESPTime &now, int &start, int &end) {
  Sched &S = sched();
  if (!S.ok || !now.is_valid()) return false;
  int today = ymd(now), cur = now.hour * 60 + now.minute;
  for (int i = 0; i < 2; i++) {
    int off;
    if (S.d[i].date == today) off = 0;
    else if (i == 1 && S.d[0].date == today) off = 1440;
    else continue;
    for (int k = 0; k < S.d[i].n; k++) {
      int s = S.d[i].s[k] + off, e = S.d[i].e[k] + off;
      if (e <= cur) continue;
      // вікно через північ: продовження сьогоднішнього — не окреме відключення
      if (off == 1440 && S.d[i].s[k] == 0 && S.d[0].n > 0 && S.d[0].e[S.d[0].n - 1] == 1440) {
        if (S.d[0].s[S.d[0].n - 1] > cur) continue;      // його вже порахували як сьогоднішнє
      }
      if (off == 0 && e == 1440 && S.d[1].n > 0 && S.d[1].s[0] == 0 && S.d[1].date != today) e = 1440 + S.d[1].e[0];
      start = s; end = e;
      return true;
    }
  }
  return false;
}

inline std::string hm(int minutes) {
  minutes %= 1440;
  char b[8]; snprintf(b, sizeof(b), "%02d:%02d", minutes / 60, minutes % 60);
  return b;
}

// ---------- журнал відключень: 20 записів [початок unix, тривалість с] ----------
typedef std::array<uint32_t, 40> Journal;

inline void journal_add(Journal &j, uint32_t start, uint32_t dur) {
  for (int i = 39; i >= 2; i--) j[i] = j[i - 2];
  j[0] = start; j[1] = dur;
}
inline std::string journal_text(const Journal &j) {
  std::string out;
  for (int i = 0; i < 40; i += 2) {
    if (j[i] == 0) break;
    char b[32]; snprintf(b, sizeof(b), "%s%u:%u", i ? ";" : "", (unsigned) j[i], (unsigned) j[i + 1]);
    out += b;
  }
  return out;
}

inline std::string dur_text(int s) {
  if (s < 0) s = 0;
  int h = s / 3600, m = (s % 3600) / 60;
  char b[48];
  if (h > 0) snprintf(b, sizeof(b), "%d год %d хв", h, m);
  else if (m > 0) snprintf(b, sizeof(b), "%d хв", m);
  else snprintf(b, sizeof(b), "%d с", s);
  return b;
}

}  // namespace sv
