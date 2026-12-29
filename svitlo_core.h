// Логіка датчика «Світло» без прив'язки до заліза: розбір графіків, найближче відключення,
// журнал, тексти для бота. Тільки стандартна бібліотека, тому цей файл перевіряється тестами
// на звичайному комп'ютері (tests/test_core.cpp).
#pragma once
#include <array>
#include <cctype>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>

namespace sv {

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
  bool dirty = true;         // налаштування змінились: перечитати
  bool failed = false;
};
inline Sched &sched() { static Sched s; return s; }

// додати вікно; сусідні вікна склеюються
inline void day_add(Day &d, int s, int e) {
  if (d.n > 0 && d.e[d.n - 1] == s) { d.e[d.n - 1] = e; return; }
  if (d.n < 8) { d.s[d.n] = s; d.e[d.n] = e; d.n++; }
}

// пункт списку «Графік: регіон» у регіон / оператор Yasno
inline bool region_ids(const std::string &opt, int &region, int &dso) {
  if (opt.rfind("Київ ·", 0) == 0) { region = 25; dso = 902; return true; }
  if (opt.find("ДнЕМ") != std::string::npos) { region = 3; dso = 301; return true; }
  if (opt.find("ЦЕК") != std::string::npos) { region = 3; dso = 303; return true; }
  return false;
}

// ---------- Yasno: відповідь ~30 КБ на всі черги, вирізаємо лише свою ----------
class YasnoCut {
 public:
  explicit YasnoCut(const std::string &group) : group_(group), key_("\"" + group + "\":") { buf_.reserve(2048); }
  // Повертає true, коли більше читати не треба (знайшли або здались).
  bool feed(const char *data, size_t len) {
    if (done_ || failed_) return true;
    buf_.append(data, len);
    if (!found_) {
      size_t p = buf_.find(key_);
      if (p != std::string::npos) { found_ = true; buf_.erase(0, p); }
      else if (buf_.size() > key_.size()) buf_.erase(0, buf_.size() - key_.size());
    }
    if (found_) {
      size_t q = buf_.find(",\"updatedOn\"");
      if (q != std::string::npos) { buf_.erase(q); done_ = true; }
      else if (buf_.size() > 6000) failed_ = true;
    }
    return done_ || failed_;
  }
  bool ok() const { return done_; }
  // JSON виду {"2.1":{"today":{…},"tomorrow":{…}}}
  std::string json() const { return "{" + buf_ + "}}"; }

 private:
  std::string group_, key_, buf_;
  bool found_ = false, done_ = false, failed_ = false;
};

// ---------- Запоріжжяобленерго ----------
// Рядок графіка для однієї черги: "10:00 &#8211; 15:00, 19:00 &#8211; 24:00". Беремо всі ГГ:ХХ по порядку, парами.
inline void zoe_parse_line(const std::string &line, Day &d) {
  d.n = 0;
  int t[16], n = 0;
  for (size_t i = 0; i + 4 < line.size() && n < 16; i++) {
    if (isdigit((uint8_t) line[i]) && isdigit((uint8_t) line[i + 1]) && line[i + 2] == ':' &&
        isdigit((uint8_t) line[i + 3]) && isdigit((uint8_t) line[i + 4]) && (i == 0 || !isdigit((uint8_t) line[i - 1]))) {
      t[n++] = ((line[i] - '0') * 10 + (line[i + 1] - '0')) * 60 + (line[i + 3] - '0') * 10 + (line[i + 4] - '0');
      i += 4;
    }
  }
  for (int k = 0; k + 1 < n; k += 2) {
    int s = t[k], e = t[k + 1];
    if (e <= s || e > 1440) continue;
    day_add(d, s, e);
  }
}

// Сторінка zoe.com.ua/outage: записи від найновішого, у кожному заголовок
// <h2>ОНОВЛЕНО ГПВ НА 12 ГРУДНЯ…</h2> або <h2>13 ГРУДНЯ … ДІЯТИМУТЬ ГПВ</h2>
// і рядки "1.1: 10:00, 15:00, …". Для кожного дня беремо перший (найсвіжіший) запис.
// Сторінка ~140 КБ, тому її згодовують шматками.
class ZoeParser {
 public:
  ZoeParser(const std::string &group, int today_dom, int tomorrow_dom) : key_(group + ":") {
    day_[0] = today_dom; day_[1] = tomorrow_dom;
    buf_.reserve(3072);
  }
  // Повертає true, коли більше читати не треба.
  bool feed(const char *data, size_t len) {
    static const char GPV[] = "\xD0\x93\xD0\x9F\xD0\x92";       // «ГПВ»
    if (done_) return true;
    buf_.append(data, len); total_ += len;
    bool more = true;
    while (more && !done_) {
      more = false;
      if (seek_ >= 0) {
        // рядок своєї черги або кінець запису, що раніше
        size_t end = buf_.find("</article>"), p = 0, hit = std::string::npos;
        while ((p = buf_.find(key_, p)) != std::string::npos) {
          if (p > 0 && (buf_[p - 1] == '>' || buf_[p - 1] == '\n' || buf_[p - 1] == ' ')) { hit = p; break; }
          p++;
        }
        if (hit != std::string::npos && (end == std::string::npos || hit < end)) {
          size_t q = buf_.find('<', hit);
          if (q == std::string::npos) { if (buf_.size() > 2500) buf_.erase(0, hit); break; }   // рядок ще не дочитано
          zoe_parse_line(buf_.substr(hit + key_.size(), q - hit - key_.size()), tmp_[seek_]);
          have_[seek_] = true; seek_ = -1; buf_.erase(0, q); more = true;
        } else if (end != std::string::npos) {
          tmp_[seek_].n = 0; have_[seek_] = true; seek_ = -1; buf_.erase(0, end + 10); more = true;   // у записі цієї черги немає
        } else if (buf_.size() > 2500) buf_.erase(0, buf_.size() - 16);
        if (have_[0] && have_[1]) done_ = true;
        continue;
      }
      size_t h = buf_.find("<h2");
      if (h == std::string::npos) {
        if (any_header_ && buf_.find("/outage/page/") != std::string::npos) done_ = true;      // записи скінчились
        else if (buf_.size() > 16) buf_.erase(0, buf_.size() - 16);
        break;
      }
      size_t he = buf_.find("</h2>", h);
      if (he == std::string::npos) { buf_.erase(0, h); if (buf_.size() > 1500) buf_.erase(0, 4); break; }
      std::string head = buf_.substr(h, he - h);
      buf_.erase(0, he + 5); more = true;
      if (head.find(GPV) == std::string::npos) continue;
      any_header_ = true;
      // число місяця: перше число в заголовку
      size_t i = head.find('>');
      i = i == std::string::npos ? 0 : i + 1;
      while (i < head.size() && !isdigit((uint8_t) head[i])) i++;
      int dd = 0;
      while (i < head.size() && isdigit((uint8_t) head[i])) dd = dd * 10 + (head[i++] - '0');
      if (dd == 0) continue;                                    // заголовок без дати
      if (dd == day_[1] && !have_[1]) seek_ = 1;
      else if (dd == day_[0] && !have_[0]) seek_ = 0;
      else if (dd != day_[0] && dd != day_[1]) done_ = true;    // пішли старіші дні
    }
    if (total_ > 400000) done_ = true;
    return done_;
  }
  bool any_header() const { return any_header_; }
  bool have(int k) const { return have_[k]; }
  const Day &day(int k) const { return tmp_[k]; }
  uint32_t total() const { return total_; }

 private:
  std::string key_, buf_;
  int day_[2];
  bool have_[2] = {false, false}, any_header_ = false, done_ = false;
  int seek_ = -1;                                               // для якого дня шукаємо рядок черги
  Day tmp_[2];
  uint32_t total_ = 0;
};

// результат ZoeParser у спільний графік; today/tomorrow: РРРРММДД
inline bool zoe_apply(const ZoeParser &z, int today, int tomorrow) {
  Sched &S = sched();
  if (!z.any_header()) { S.ok = false; S.failed = true; return false; }
  for (int k = 0; k < 2; k++) {
    S.d[k] = z.have(k) ? z.day(k) : Day();
    S.d[k].date = k ? tomorrow : today;
    S.d[k].status = (z.have(k) || k == 0) ? "ScheduleApplies" : "WaitingForSchedule";
  }
  S.ok = true; S.failed = false;
  return true;
}

// ---------- Київська область (ДТЕК КРЕМ) ----------
// Файл kyiv-region.json ~60 КБ: на початку "fact": {"data": {"<епоха дня>": {"GPV1.1": {"1": "yes", … "24": "no"}, …}, …},
// "update": …}, далі тижневий "preset", який не потрібен. Читаємо лише "fact" і зупиняємось на "update".
// Значення години: no = вся година без світла, first / second = перша / друга половина,
// maybe, mfirst, msecond = можливе відключення (як Possible у Yasno, не рахуємо), yes = світло є.
// Коли ДТЕК оголошує екстрені відключення і прибирає графік, збирач пише "emergency":true перед "update", а днів немає.
class KremParser {
 public:
  explicit KremParser(const std::string &group) : key_("\"GPV" + group + "\"") { buf_.reserve(1024); }
  // Повертає true, коли більше читати не треба.
  bool feed(const char *data, size_t len) {
    if (done_) return true;
    buf_.append(data, len); total_ += len;
    bool more = true;
    while (more && !done_) {
      more = false;
      if (!in_fact_) {
        size_t p = buf_.find("\"fact\"");
        if (p == std::string::npos) { if (buf_.size() > 16) buf_.erase(0, buf_.size() - 16); break; }
        buf_.erase(0, p + 6); in_fact_ = true; more = true; continue;
      }
      if (!emergency_) {
        size_t pe = buf_.find("\"emergency\":true"), u = buf_.find("\"update\"");
        if (pe != std::string::npos && (u == std::string::npos || pe < u)) emergency_ = true;
      }
      bool part = false;
      size_t pd = find_day(part), pg = buf_.find(key_), pu = buf_.find("\"update\"");
      size_t first = pd < pg ? pd : pg; if (pu < first) first = pu;
      if (first == std::string::npos) { if (buf_.size() > 64) buf_.erase(0, buf_.size() - 64); break; }
      if (first == pd && part) { if (pd > 32) buf_.erase(0, pd - 32); break; }   // ключ обірвався на межі шматка; хвіст лишаємо для "emergency"
      if (first == pu) { done_ = true; break; }
      if (first == pd) {
        size_t q = buf_.find('"', pd + 1);
        long long e = 0;
        for (size_t i = pd + 1; i < q; i++) e = e * 10 + (buf_[i] - '0');
        if (ndays_ < 3) { epoch_[ndays_] = (uint32_t) e; got_[ndays_] = false; ndays_++; }
        buf_.erase(0, q + 1); more = true; continue;
      }
      // своя черга: чекаємо, поки об'єкт дочитається до '}'
      size_t end = buf_.find('}', pg);
      if (end == std::string::npos) { buf_.erase(0, pg); if (buf_.size() > 2000) done_ = true; break; }
      if (ndays_ > 0 && !got_[ndays_ - 1]) parse_hours(buf_.substr(pg + key_.size(), end - pg - key_.size()), day_[ndays_ - 1]), got_[ndays_ - 1] = true;
      buf_.erase(0, end + 1); more = true;
    }
    if (total_ > 40000) done_ = true;
    return done_;
  }
  int days() const { return ndays_; }
  uint32_t epoch(int k) const { return epoch_[k]; }
  bool have(int k) const { return got_[k]; }
  const Day &day(int k) const { return day_[k]; }
  uint32_t total() const { return total_; }
  bool emergency() const { return emergency_; }
  bool any_group() const { for (int k = 0; k < ndays_; k++) if (got_[k]) return true; return false; }

 private:
  // ключ дня: "1798063200" (9-11 цифр у лапках, далі двокрапка)
  size_t find_day(bool &part) const {
    part = false;
    for (size_t i = 0; i < buf_.size(); i++) {
      if (buf_[i] != '"') continue;
      size_t j = i + 1;
      while (j < buf_.size() && isdigit((uint8_t) buf_[j])) j++;
      size_t n = j - i - 1;
      if (j >= buf_.size()) { if (n <= 11) { part = true; return i; } return std::string::npos; }
      if (buf_[j] != '"' || n < 9 || n > 11) continue;
      size_t k = j + 1;
      while (k < buf_.size() && (buf_[k] == ' ' || buf_[k] == '\n' || buf_[k] == '\r')) k++;
      if (k >= buf_.size()) { part = true; return i; }
      if (buf_[k] == ':') return i;
    }
    return std::string::npos;
  }
  // {"1": "yes", "2": "no", …}
  static void parse_hours(const std::string &s, Day &d) {
    char v[25] = {0};
    size_t p = 0;
    while ((p = s.find('"', p)) != std::string::npos) {
      size_t q = s.find('"', p + 1); if (q == std::string::npos) break;
      int h = atoi(s.c_str() + p + 1);
      size_t a = s.find('"', q + 1); if (a == std::string::npos) break;
      size_t b = s.find('"', a + 1); if (b == std::string::npos) break;
      std::string val = s.substr(a + 1, b - a - 1);
      if (h >= 1 && h <= 24) v[h] = val == "no" ? 'n' : val == "first" ? 'f' : val == "second" ? 's' : 'y';
      p = b + 1;
    }
    d.n = 0;
    for (int h = 1; h <= 24; h++) {
      int s0 = (h - 1) * 60;
      if (v[h] == 'n') day_add(d, s0, s0 + 60);
      else if (v[h] == 'f') day_add(d, s0, s0 + 30);
      else if (v[h] == 's') day_add(d, s0 + 30, s0 + 60);
    }
  }
  std::string key_, buf_;
  bool in_fact_ = false, done_ = false, emergency_ = false;
  int ndays_ = 0;
  uint32_t epoch_[3] = {0, 0, 0};
  bool got_[3] = {false, false, false};
  Day day_[3];
  uint32_t total_ = 0;
};

// результат KremParser у спільний графік. date_of: епоха початку дня у РРРРММДД (місцевий час).
template<typename F> bool krem_apply(const KremParser &k, int today, int tomorrow, F date_of) {
  Sched &S = sched();
  if (k.emergency()) {                            // графіки не діють: сьогодні екстрені, про завтра ще нічого не відомо
    S.d[0] = Day(); S.d[0].date = today; S.d[0].status = "EmergencyShutdowns";
    S.d[1] = Day(); S.d[1].date = tomorrow; S.d[1].status = "WaitingForSchedule";
    S.ok = true; S.failed = false;
    return true;
  }
  if (!k.any_group()) { S.ok = false; S.failed = true; return false; }
  int want[2] = {today, tomorrow};
  for (int i = 0; i < 2; i++) {
    S.d[i] = Day(); S.d[i].date = want[i]; S.d[i].status = "WaitingForSchedule";
    for (int j = 0; j < k.days(); j++) {
      if (k.have(j) && date_of(k.epoch(j)) == want[i]) { S.d[i] = k.day(j); S.d[i].date = want[i]; S.d[i].status = "ScheduleApplies"; break; }
    }
  }
  S.ok = true; S.failed = false;
  return true;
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

// Сьогодні екстрені відключення, графік не діє.
inline bool emergency_at(int today) {
  Sched &S = sched();
  if (!S.ok) return false;
  for (int i = 0; i < 2; i++) if (S.d[i].date == today) return S.d[i].status == "EmergencyShutdowns";
  return false;
}

// Найближче відключення за графіком. today: РРРРММДД, cur: хвилини від півночі.
// start/end: хвилини від сьогоднішньої півночі (може бути > 1440).
// Повертає false, якщо графіка немає або попереду нічого.
inline bool next_outage_at(int today, int cur, int &start, int &end) {
  Sched &S = sched();
  if (!S.ok) return false;
  for (int i = 0; i < 2; i++) {
    int off;
    if (S.d[i].date == today) off = 0;
    else if (i == 1 && S.d[0].date == today) off = 1440;
    else continue;
    for (int k = 0; k < S.d[i].n; k++) {
      int s = S.d[i].s[k] + off, e = S.d[i].e[k] + off;
      if (e <= cur) continue;
      // вікно через північ: продовження сьогоднішнього: не окреме відключення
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
inline std::string hm24(int minutes) { return minutes == 1440 ? std::string("24:00") : hm(minutes); }

// Тихі години: з a до b (години доби), проміжок може переходити через північ. a == b: вимкнено.
inline bool quiet_hour(int h, int a, int b) {
  return a < b ? (h >= a && h < b) : a > b ? (h >= a || h < b) : false;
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

// ---------- відповіді бота на кнопки ----------
// «Графік»: вікна відключень на сьогодні і завтра. today: РРРРММДД або 0, якщо час ще невідомий.
// Рядок одного дня: «Сьогодні: 05:30 до 09:00, 19:00 до 24:00»
inline std::string day_line(const Day &d, int today) {
  std::string m = d.date == today ? "Сьогодні: " : "Завтра: ";
  if (d.status == "EmergencyShutdowns") return m + "екстрені відключення, графік не діє";
  if (d.n == 0) return m + (d.status == "ScheduleApplies" ? "відключень немає" : "графіка ще немає");
  for (int k = 0; k < d.n; k++) m += std::string(k ? ", " : "") + hm(d.s[k]) + " до " + hm24(d.e[k]);
  return m;
}

inline std::string sched_message_at(int today, const std::string &place, bool enabled, const std::string &ip) {
  Sched &S = sched();
  if (!enabled) return "📅 " + place + ": графік не налаштовано. Оберіть регіон і чергу на сторінці датчика: http://" + ip;
  if (!S.ok || today == 0) return "📅 " + place + ": графік зараз недоступний, спробуйте трохи пізніше.";
  std::string m = "📅 " + place + ", відключення за графіком";
  for (int i = 0; i < 2; i++) {
    const Day &d = S.d[i];
    if (d.date == 0 || d.date < today) continue;
    m += "\n" + day_line(d, today);
  }
  return m;
}

// ---------- зміна графіка ----------
// Відбиток дня: стан і вікна. Однаковий графік дає однаковий відбиток.
inline int day_sig(const Day &d) {
  uint32_t h = 2166136261u;
  auto mix = [&h](uint32_t v) { h ^= v; h *= 16777619u; };
  for (char c : d.status) mix((uint8_t) c);
  for (int k = 0; k < d.n; k++) { mix(d.s[k]); mix(d.e[k]); }
  return (int) (h & 0x7fffffff) | 1;           // ніколи не 0: 0 означає «ще не бачили»
}

// Порівнює свіжий графік із запам'ятованим. mem: [дата0, відбиток0, дата1, відбиток1].
// Повертає маску змінених днів (біт 0: d[0], біт 1: d[1]) і оновлює mem.
// День, якого ще не бачили (новий після півночі, перший запуск, нова черга), запам'ятовується мовчки.
inline int sched_changes(std::array<int, 4> &mem, int today) {
  Sched &S = sched();
  if (!S.ok) return 0;
  int out[4] = {0, 0, 0, 0}, mask = 0;
  for (int i = 0; i < 2; i++) {
    const Day &d = S.d[i];
    if (d.date == 0 || d.date < today) continue;
    int sig = day_sig(d);
    for (int j = 0; j < 2; j++)
      if (mem[j * 2] == d.date && mem[j * 2 + 1] != 0 && mem[j * 2 + 1] != sig) mask |= 1 << i;
    out[i * 2] = d.date; out[i * 2 + 1] = sig;
  }
  for (int j = 0; j < 4; j++) mem[j] = out[j];
  return mask;
}

inline std::string sched_change_message(int today, const std::string &place, int mask) {
  Sched &S = sched();
  std::string m = "📅 " + place + ": графік відключень змінився";
  for (int i = 0; i < 2; i++) if (mask & (1 << i)) m += "\n" + day_line(S.d[i], today);
  return m;
}

// «Журнал»: останні п'ять відключень. when(unix) повертає «12.12 21:36» за місцевим часом.
template<typename F> std::string journal_message_with(const Journal &j, const std::string &place, F when) {
  if (j[0] == 0) return "📋 " + place + ": відключень ще не було.";
  std::string m = "📋 " + place + ", останні відключення";
  for (int i = 0; i < 10; i += 2) {
    if (j[i] == 0) break;
    m += "\n" + when(j[i]) + ", не було " + dur_text((int) j[i + 1]);
  }
  return m;
}

// Час із заголовка Date відповіді сервера (RFC 7231): "Sun, 20 Dec 2026 00:34:05 GMT".
// Повертає unix-час UTC або 0, якщо рядок не схожий на дату.
inline long long http_date_epoch(const std::string &s) {
  static const char *mon = "JanFebMarAprMayJunJulAugSepOctNovDec";
  char m[4] = {0};
  int d = 0, y = 0, hh = 0, mm = 0, ss = 0;
  size_t c = s.find(", ");
  if (c == std::string::npos) return 0;
  if (sscanf(s.c_str() + c + 2, "%d %3s %d %d:%d:%d", &d, m, &y, &hh, &mm, &ss) != 6) return 0;
  const char *f = strstr(mon, m);
  if (f == nullptr || strlen(m) != 3 || (f - mon) % 3 != 0) return 0;
  int mo = (int) (f - mon) / 3 + 1;
  if (y < 2020 || y > 2100 || d < 1 || d > 31 || hh > 23 || mm > 59 || ss > 60) return 0;
  // дні від 1970-01-01 (алгоритм days_from_civil, Howard Hinnant)
  int yy = y - (mo <= 2);
  int era = yy / 400, yoe = yy - era * 400;
  int doy = (153 * (mo + (mo > 2 ? -3 : 9)) + 2) / 5 + d - 1;
  int doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  long long days = (long long) era * 146097 + doe - 719468;
  return days * 86400 + hh * 3600 + mm * 60 + ss;
}

}  // namespace sv
