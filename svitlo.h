// Датчик «Світло»: частина, прив'язана до заліза (мережа, час, пароль сторінки). Уся логіка в svitlo_core.h.
#pragma once
#include "esphome.h"
#include <sys/time.h>
#include "esphome/components/web_server_base/web_server_base.h"
#include "svitlo_core.h"

namespace sv {

// ---------- пароль сторінки ----------
// Порожній пароль: сторінка відкрита. Інакше браузер питає логін admin і цей пароль.
inline void web_lock(const std::string &pass) {
  static char buf[40];
  auto *b = esphome::web_server_base::global_web_server_base;
  if (b == nullptr) return;
  if (pass.empty()) { b->set_auth_username(nullptr); return; }
  strlcpy(buf, pass.c_str(), sizeof(buf));
  b->set_auth_password(buf);
  b->set_auth_username("admin");
}

// ---------- час із відповіді Telegram ----------
// Після повного знеструмлення точний час від SNTP інколи приходить за 20+ с, а повідомлення
// «світло повернулось» чекає на час. Сервер Telegram кладе час у заголовок Date кожної
// відповіді, тож ставимо годинник з нього, якщо SNTP ще не встиг. Потім SNTP уточнить сам.
inline void time_from_http(const std::string &date) {
  if (::time(nullptr) > 1600000000) return;          // час уже є
  long long e = http_date_epoch(date);
  if (e <= 0) return;
  struct timeval tv = {(time_t) e, 0};
  settimeofday(&tv, nullptr);
  ESP_LOGI("svitlo", "Час узято з відповіді Telegram: %s", date.c_str());
}

// ---------- графік відключень ----------
inline int ymd(const esphome::ESPTime &t) { return t.year * 10000 + t.month * 100 + t.day_of_month; }

inline void parse_day(JsonObject o, Day &d) {
  d.n = 0; d.date = 0; d.status = o["status"] | "";
  const char *dt = o["date"] | "";
  int y = 0, m = 0, dd = 0;
  if (sscanf(dt, "%d-%d-%d", &y, &m, &dd) == 3) d.date = y * 10000 + m * 100 + dd;
  JsonArray slots = o["slots"];
  for (JsonObject sl : slots) {
    const char *type = sl["type"] | "";
    if (strcmp(type, "Definite") != 0) continue;
    day_add(d, sl["start"] | 0, sl["end"] | 0);
  }
}

// Перевірка «світло зникло» під час довгого завантаження: поки читаємо графік, звичайний
// опит напруги стоїть, тому раз на 250 мс питаємо stop() і кидаємо завантаження.
using StopFn = std::function<bool()>;

// Читає відповідь шматками по 512 байт і віддає їх у feed, поки той не скаже «досить».
// Повертає true, якщо завантаження перервано через stop().
template<typename F> bool read_stream(const std::shared_ptr<esphome::http_request::HttpContainer> &c, F feed, const StopFn &stop) {
  uint8_t chunk[512];
  uint32_t last = millis(), checked = millis();
  bool stopped = false;
  while (true) {
    if (stop && millis() - checked >= 250) {
      checked = millis();
      if (stop()) { stopped = true; break; }
    }
    int r = c->read(chunk, sizeof(chunk));
    App.feed_wdt(); yield();
    auto res = esphome::http_request::http_read_loop_result(r, last, 8000, c->is_read_complete());
    if (res == esphome::http_request::HttpReadLoopResult::RETRY) continue;
    if (res != esphome::http_request::HttpReadLoopResult::DATA) break;
    if (feed((const char *) chunk, (size_t) r)) break;
  }
  c->end();
  return stopped;
}

// Завантаження перервали, бо зникло світло: старий графік лишаємо, перечитаємо пізніше.
inline bool fetch_stopped() {
  Sched &S = sched();
  S.dirty = true;
  ESP_LOGW("svitlo", "Графік: завантаження перервано, напруга впала");
  return false;
}

inline bool fetch_zoe(esphome::http_request::HttpRequestComponent *http, const std::string &group, const esphome::ESPTime &now, const StopFn &stop) {
  Sched &S = sched();
  esphome::ESPTime tom = esphome::ESPTime::from_epoch_local(now.timestamp + 86400);
  auto c = http->get(std::string("https://www.zoe.com.ua/outage/"));
  if (c == nullptr) { S.failed = true; return false; }
  if (c->status_code != 200) { ESP_LOGW("svitlo", "Графік ЗОЕ: HTTP %d", c->status_code); c->end(); S.failed = true; return false; }
  ZoeParser z(group, now.day_of_month, tom.day_of_month);
  if (read_stream(c, [&](const char *d, size_t n) { return z.feed(d, n); }, stop)) return fetch_stopped();
  if (!zoe_apply(z, ymd(now), ymd(tom))) {
    ESP_LOGW("svitlo", "Графік ЗОЕ: на сторінці немає записів (прочитано %u Б)", (unsigned) z.total());
    return false;
  }
  ESP_LOGI("svitlo", "Графік ЗОЕ: черга %s, сьогодні %d вікон, завтра %d, прочитано %u Б", group.c_str(), S.d[0].n, S.d[1].n, (unsigned) z.total());
  return true;
}

inline bool fetch(esphome::http_request::HttpRequestComponent *http, const std::string &region_opt, std::string group, const esphome::ESPTime &now, const StopFn &stop) {
  Sched &S = sched();
  S.fetched_ms = millis(); S.dirty = false;
  int region, dso;
  while (!group.empty() && group.back() == ' ') group.pop_back();
  if (region_opt.rfind("Запоріжжя", 0) == 0) {
    if (group.empty()) { S.ok = false; S.failed = false; return false; }
    return fetch_zoe(http, group, now, stop);
  }
  if (!region_ids(region_opt, region, dso) || group.empty()) { S.ok = false; S.failed = false; return false; }
  char url[160];
  snprintf(url, sizeof(url), "https://app.yasno.ua/api/blackout-service/public/shutdowns/regions/%d/dsos/%d/planned-outages", region, dso);
  auto c = http->get(std::string(url));
  if (c == nullptr) { S.failed = true; return false; }
  if (c->status_code != 200) { ESP_LOGW("svitlo", "Графік: HTTP %d", c->status_code); c->end(); S.failed = true; return false; }
  YasnoCut y(group);
  if (read_stream(c, [&](const char *d, size_t n) { return y.feed(d, n); }, stop)) return fetch_stopped();
  if (!y.ok()) { ESP_LOGW("svitlo", "Графік: чергу «%s» не знайдено", group.c_str()); S.ok = false; S.failed = true; return false; }
  bool ok = esphome::json::parse_json(y.json(), [&](JsonObject root) -> bool {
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

inline bool next_outage(const esphome::ESPTime &now, int &start, int &end) {
  if (!now.is_valid()) return false;
  return next_outage_at(ymd(now), now.hour * 60 + now.minute, start, end);
}

inline std::string sched_message(const esphome::ESPTime &now, const std::string &place, bool enabled, const std::string &ip) {
  return sched_message_at(now.is_valid() ? ymd(now) : 0, place, enabled, ip);
}

inline std::string journal_message(const Journal &j, const std::string &place) {
  return journal_message_with(j, place, [](uint32_t ts) { return esphome::ESPTime::from_epoch_local(ts).strftime("%d.%m %H:%M"); });
}

}  // namespace sv
