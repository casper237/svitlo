// Тести логіки датчика «Світло». Збираються звичайним компілятором:
//   g++ -std=c++17 -I. tests/test_core.cpp -o test_core && ./test_core
#include "svitlo_core.h"
#include <algorithm>
#include <fstream>
#include <iostream>
#include <sstream>
#include <vector>

static int failed = 0, checked = 0;
#define CHECK(cond) do { checked++; if (!(cond)) { failed++; std::cout << "FAIL " << __FILE__ << ":" << __LINE__ << "  " #cond "\n"; } } while (0)
#define EQ(a, b) do { checked++; auto va = (a); auto vb = (b); if (!(va == vb)) { failed++; std::cout << "FAIL " << __FILE__ << ":" << __LINE__ << "  " #a " == " #b "\n   got:  " << va << "\n   want: " << vb << "\n"; } } while (0)

static std::string slurp(const std::string &path) {
  std::ifstream f(path, std::ios::binary);
  if (!f) { std::cout << "cannot open " << path << "\n"; exit(2); }
  std::stringstream ss; ss << f.rdbuf(); return ss.str();
}
static std::string win(const sv::Day &d) {
  std::string out;
  for (int k = 0; k < d.n; k++) out += (k ? "," : "") + std::to_string(d.s[k]) + "-" + std::to_string(d.e[k]);
  return out;
}
static sv::Day line(const std::string &s) { sv::Day d; sv::zoe_parse_line(s, d); return d; }
static sv::Day day(int date, const std::string &status, std::vector<std::pair<int, int>> w) {
  sv::Day d; d.date = date; d.status = status;
  for (auto &p : w) sv::day_add(d, p.first, p.second);
  return d;
}
static void set_sched(const sv::Day &a, const sv::Day &b) {
  auto &S = sv::sched(); S.d[0] = a; S.d[1] = b; S.ok = true; S.failed = false;
}

static void test_zoe_line() {
  EQ(win(line(" 10:00 &#8211; 15:00, 19:00 &#8211; 24:00")), "600-900,1140-1440");
  EQ(win(line(" 00:00 - 00:30, 10:00 - 15:00")), "0-30,600-900");
  EQ(win(line(" 05:30 &#8211; 10:30, 10:30 &#8211; 12:00")), "330-720");          // сусідні склеюються
  EQ(win(line(" 15:00 &#8211; 10:00, 19:00 &#8211; 20:00")), "1140-1200");        // кінець раніше початку: пропустити
  EQ(win(line(" відключень немає")), "");
  EQ(win(line(" 07:30 &#8211; 12:30, 16:30")), "450-750");                        // непарний хвіст відкидається
}

static sv::ZoeParser run_zoe(const std::string &page, const std::string &group, int d0, int d1, size_t chunk) {
  sv::ZoeParser z(group, d0, d1);
  for (size_t p = 0; p < page.size(); p += chunk)
    if (z.feed(page.data() + p, std::min(chunk, page.size() - p))) break;
  return z;
}

static void test_zoe_page(const std::string &dir) {
  const std::string page = slurp(dir + "/zoe_2026-12-12.html");
  // сторінка від 12 грудня: є запис на 13-те і два оновлення на 12-те (беремо новіше, від 20:55)
  for (size_t chunk : {(size_t) 512, (size_t) 1, (size_t) 7, (size_t) 1460, (size_t) 100000}) {
    auto z = run_zoe(page, "1.1", 12, 13, chunk);
    CHECK(z.any_header()); CHECK(z.have(0)); CHECK(z.have(1));
    EQ(win(z.day(0)), "600-900,1140-1440");
    EQ(win(z.day(1)), "330-630,870-1170,1410-1440");
    CHECK(z.total() < 120000);                                   // не читаємо сторінку до кінця
  }
  { auto z = run_zoe(page, "5.2", 12, 13, 512);
    EQ(win(z.day(0)), "360-510,750-1050");                       // в оновленні від 20:55 вечірнього вікна вже немає
    EQ(win(z.day(1)), "720-1020,1260-1440"); }
  { auto z = run_zoe(page, "6.2", 12, 13, 512);
    EQ(win(z.day(0)), "0-90,480-780,1020-1290");
    EQ(win(z.day(1)), "510-810,1050-1350"); }
  { auto z = run_zoe(page, "2.1", 12, 13, 512);
    EQ(win(z.day(0)), "0-90,420-630,870-1170,1410-1440"); }
  { auto z = run_zoe(page, "1.1", 13, 14, 512);                  // назавтра: на 14-те запису ще немає
    CHECK(z.have(0)); CHECK(!z.have(1));
    EQ(win(z.day(0)), "330-630,870-1170,1410-1440"); }
  { auto z = run_zoe(page, "1.1", 20, 21, 512);                  // записів на ці дні немає зовсім
    CHECK(z.any_header()); CHECK(!z.have(0)); CHECK(!z.have(1)); }
  { auto z = run_zoe(page, "9.9", 12, 13, 512);                  // черги не існує: записи є, вікон немає
    CHECK(z.have(0)); EQ(win(z.day(0)), ""); }
  { auto z = run_zoe("<html><body>нічого схожого</body></html>", "1.1", 12, 13, 512);
    CHECK(!z.any_header()); }

  // результат у спільний графік
  { auto z = run_zoe(page, "1.1", 12, 13, 512);
    CHECK(sv::zoe_apply(z, 20261212, 20261213));
    EQ(sv::text(), "20261212|ScheduleApplies|600-900,1140-1440|20261213|ScheduleApplies|330-630,870-1170,1410-1440"); }
  { auto z = run_zoe(page, "1.1", 13, 14, 512);
    CHECK(sv::zoe_apply(z, 20261213, 20261214));
    EQ(sv::text(), "20261213|ScheduleApplies|330-630,870-1170,1410-1440|20261214|WaitingForSchedule|"); }
  { auto z = run_zoe("<p>порожньо</p>", "1.1", 12, 13, 512);
    CHECK(!sv::zoe_apply(z, 20261212, 20261213));
    EQ(sv::text(), "err"); }
}

static void test_zoe_headers() {
  // число місяця може стояти і до, і після слова «ГПВ»
  const std::string a = "<article><h2>13 ГРУДНЯ ПО ЗАПОРІЗЬКІЙ ОБЛАСТІ ДІЯТИМУТЬ ГПВ</h2><p>1.1: 05:30 &#8211; 10:30<br />\n1.2: 01:00 &#8211; 02:00</p></article>";
  const std::string b = "<article><h2 class=\"t\">ОНОВЛЕНО ГПВ НА 12 ГРУДНЯ (оновлено 20:55)</h2><p>1.1: 10:00 &#8211; 15:00<br />\n1.2: 03:00 &#8211; 04:00</p></article>";
  const std::string old = "<article><h2>ГПВ НА 11 ГРУДНЯ</h2><p>1.1: 00:00 &#8211; 23:00</p></article>";
  const std::string menu = "<h2>Графіки відключень</h2><h2>ГПВ: загальна інформація</h2>";
  auto z = run_zoe(menu + a + b + old + "<a href=\"/outage/page/2/\">", "1.1", 12, 13, 5);
  EQ(win(z.day(0)), "600-900"); EQ(win(z.day(1)), "330-630");
  auto z2 = run_zoe(menu + a + b + old, "1.2", 12, 13, 3);
  EQ(win(z2.day(0)), "180-240"); EQ(win(z2.day(1)), "60-120");
  // «11.1:» не має зійтися з чергою «1.1»
  auto z3 = run_zoe("<h2>ГПВ НА 12 ГРУДНЯ</h2><p>11.1: 01:00 &#8211; 02:00<br />\n1.1: 03:00 &#8211; 04:00</p></article>", "1.1", 12, 13, 512);
  EQ(win(z3.day(0)), "180-240");
}

static void test_yasno(const std::string &dir) {
  const std::string body = slurp(dir + "/yasno_kyiv.json");
  for (const char *g : {"1.1", "2.1", "34.1", "60.1"}) {       // перша, середні й остання у відповіді
    for (size_t chunk : {(size_t) 512, (size_t) 1, (size_t) 13, (size_t) 100000}) {
      sv::YasnoCut y(g);
      for (size_t p = 0; p < body.size(); p += chunk)
        if (y.feed(body.data() + p, std::min(chunk, body.size() - p))) break;
      CHECK(y.ok());
      const std::string js = y.json();
      EQ(js.rfind(std::string("{\"") + g + "\":{\"today\":", 0), (size_t) 0);
      CHECK(js.find("\"tomorrow\":") != std::string::npos);
      CHECK(js.find("updatedOn") == std::string::npos);
      int depth = 0; bool bal = true;
      for (char c : js) { if (c == '{') depth++; else if (c == '}') { depth--; if (depth < 0) bal = false; } }
      CHECK(bal && depth == 0);
      CHECK(js.size() < 4000);
    }
  }
  sv::YasnoCut none("99.9");
  none.feed(body.data(), body.size());
  CHECK(!none.ok());
  // «1.1» не має зійтися з «11.1»
  sv::YasnoCut y("1.1");
  const std::string fake = "{\"11.1\":{\"today\":{\"a\":1},\"updatedOn\":\"x\"},\"1.1\":{\"today\":{\"a\":2},\"updatedOn\":\"y\"}}";
  y.feed(fake.data(), fake.size());
  EQ(y.json(), "{\"1.1\":{\"today\":{\"a\":2}}}");
}

static void test_regions() {
  int r = 0, d = 0;
  CHECK(sv::region_ids("Київ · ДТЕК Київські електромережі", r, d)); EQ(r, 25); EQ(d, 902);
  CHECK(sv::region_ids("Дніпро · ДнЕМ", r, d)); EQ(r, 3); EQ(d, 301);
  CHECK(sv::region_ids("Дніпро · ЦЕК", r, d)); EQ(r, 3); EQ(d, 303);
  CHECK(!sv::region_ids("Вимкнено", r, d));
  CHECK(!sv::region_ids("Запоріжжя · Запоріжжяобленерго", r, d));
  CHECK(!sv::region_ids("Київська область · ДТЕК Київські регіональні електромережі", r, d));
}

static sv::KremParser run_krem(const std::string &file, const std::string &group, size_t chunk) {
  sv::KremParser k(group);
  for (size_t i = 0; i < file.size(); i += chunk)
    if (k.feed(file.data() + i, std::min(chunk, file.size() - i))) break;
  return k;
}
static int krem_date(uint32_t e) { return e == 1798063200u ? 20261224 : e == 1798063200u + 86400 ? 20261225 : 0; }

static void test_krem(const std::string &dir) {
  const std::string file = slurp(dir + "/krem_2026-12-24.json");
  for (size_t chunk : {1, 7, 64, 512, 4096}) {
    auto k = run_krem(file, "1.1", chunk);
    EQ(k.days(), 1); EQ(k.epoch(0), 1798063200u); CHECK(k.have(0));
    EQ(win(k.day(0)), std::string("360-450,630-930,1260-1440"));
    CHECK(k.total() < 12000);                                    // тижневий preset не читаємо
  }
  EQ(win(run_krem(file, "2.1", 512).day(0)), std::string("0-240,690-1080"));
  EQ(win(run_krem(file, "6.2", 512).day(0)), std::string("0-30,420-720,1050-1320"));
  { auto k = run_krem(file, "9.9", 512); CHECK(!k.any_group()); }
  { auto k = run_krem(file, "6.2", 512);
    CHECK(sv::krem_apply(k, 20261224, 20261225, krem_date));
    auto &S = sv::sched(); CHECK(S.ok);
    EQ(S.d[0].date, 20261224); EQ(S.d[0].status, std::string("ScheduleApplies")); EQ(win(S.d[0]), std::string("0-30,420-720,1050-1320"));
    EQ(S.d[1].date, 20261225); EQ(S.d[1].status, std::string("WaitingForSchedule")); EQ(S.d[1].n, 0); }
  { auto k = run_krem(file, "6.2", 512);                         // дані вчорашні: на сьогодні графіка немає
    CHECK(sv::krem_apply(k, 20261225, 20261226, krem_date));
    EQ(sv::sched().d[0].status, std::string("WaitingForSchedule")); }
  { auto k = run_krem(file, "9.9", 512);
    CHECK(!sv::krem_apply(k, 20261224, 20261225, krem_date)); CHECK(sv::sched().failed); }
  { const std::string em = "{\"fact\":{\"emergency\":true,\"data\":{},\"update\":\"29.12.2026 13:40\"},\"checked\":\"2026-12-29T11:40:00.000Z\"}";   // екстрені відключення
    for (size_t chunk : {1, 7, 512}) {
      auto k = run_krem(em, "1.1", chunk);
      CHECK(k.emergency()); CHECK(!k.any_group());
      CHECK(sv::krem_apply(k, 20261229, 20261230, krem_date));
      EQ(sv::text(), std::string("20261229|EmergencyShutdowns||20261230|WaitingForSchedule|"));
      CHECK(sv::emergency_at(20261229)); CHECK(!sv::emergency_at(20261230));
      int st, en; CHECK(!sv::next_outage_at(20261229, 600, st, en));
      EQ(sv::sched_message_at(20261229, "Дім", true, ""), std::string("📅 Дім, відключення за графіком\nСьогодні: екстрені відключення, графік не діє\nЗавтра: графіка ще немає"));
    }
    CHECK(!run_krem(file, "1.1", 512).emergency()); }
  { const std::string own = slurp(dir + "/krem_own_2026-12-24.json");   // наш збирач svitlo-data: той самий fact, без пробілів
    for (size_t chunk : {1, 13, 512}) { auto k = run_krem(own, "1.1", chunk); EQ(k.days(), 1); EQ(win(k.day(0)), std::string("360-450,630-930,1260-1440")); }
    EQ(win(run_krem(own, "6.2", 512).day(0)), std::string("0-30,420-720,1050-1320")); }
  // два дні
  { std::string two = "{\"fact\": {\"data\": {\"1798063200\": {\"GPV1.1\": {\"1\": \"no\", \"2\": \"maybe\", \"3\": \"second\"}},"
                      " \"1798149600\": {\"GPV1.1\": {\"24\": \"first\"}}}, \"update\": \"x\"}, \"preset\": {\"GPV1.1\": {\"1\": \"no\"}}}";
    auto k = run_krem(two, "1.1", 5);
    EQ(k.days(), 2); EQ(win(k.day(0)), std::string("0-60,150-180")); EQ(win(k.day(1)), std::string("1380-1410")); }
}

static void test_next_outage() {
  int s = 0, e = 0;
  const int T = 20261212, M = 20261213;
  set_sched(day(T, "ScheduleApplies", {{330, 540}, {810, 1230}}), day(M, "WaitingForSchedule", {}));
  CHECK(sv::next_outage_at(T, 0, s, e)); EQ(s, 330); EQ(e, 540);           // до першого вікна
  CHECK(sv::next_outage_at(T, 400, s, e)); EQ(s, 330); EQ(e, 540);         // всередині вікна
  CHECK(sv::next_outage_at(T, 540, s, e)); EQ(s, 810); EQ(e, 1230);        // рівно на кінці: наступне
  CHECK(!sv::next_outage_at(T, 1230, s, e));                               // попереду нічого
  // завтрашні вікна рахуються від сьогоднішньої півночі
  set_sched(day(T, "ScheduleApplies", {{330, 540}}), day(M, "ScheduleApplies", {{120, 300}}));
  CHECK(sv::next_outage_at(T, 600, s, e)); EQ(s, 1560); EQ(e, 1740);
  // вікно через північ: одне відключення, а не два
  set_sched(day(T, "ScheduleApplies", {{1320, 1440}}), day(M, "ScheduleApplies", {{0, 90}, {600, 700}}));
  CHECK(sv::next_outage_at(T, 1000, s, e)); EQ(s, 1320); EQ(e, 1530);
  CHECK(sv::next_outage_at(T, 1400, s, e)); EQ(s, 1320); EQ(e, 1530);
  // сервер ще показує вчора як «сьогодні»: беремо другий день
  set_sched(day(20261211, "ScheduleApplies", {{60, 120}}), day(T, "ScheduleApplies", {{700, 800}}));
  CHECK(sv::next_outage_at(T, 100, s, e)); EQ(s, 700); EQ(e, 800);
  // графіка немає
  sv::sched().ok = false;
  CHECK(!sv::next_outage_at(T, 0, s, e));
}

static void test_small() {
  EQ(sv::hm(0), "00:00"); EQ(sv::hm(330), "05:30"); EQ(sv::hm(1439), "23:59"); EQ(sv::hm(1440), "00:00"); EQ(sv::hm(1530), "01:30");
  EQ(sv::hm24(1440), "24:00"); EQ(sv::hm24(600), "10:00");
  EQ(sv::dur_text(0), "0 с"); EQ(sv::dur_text(21), "21 с"); EQ(sv::dur_text(60), "1 хв"); EQ(sv::dur_text(3599), "59 хв");
  EQ(sv::dur_text(3600), "1 год 0 хв"); EQ(sv::dur_text(9000), "2 год 30 хв"); EQ(sv::dur_text(-5), "0 с");
  // тихі години з 23 до 7
  CHECK(sv::quiet_hour(23, 23, 7)); CHECK(sv::quiet_hour(0, 23, 7)); CHECK(sv::quiet_hour(6, 23, 7));
  CHECK(!sv::quiet_hour(7, 23, 7)); CHECK(!sv::quiet_hour(12, 23, 7)); CHECK(!sv::quiet_hour(22, 23, 7));
  // у межах однієї доби і вимкнено
  CHECK(sv::quiet_hour(1, 1, 5)); CHECK(sv::quiet_hour(4, 1, 5)); CHECK(!sv::quiet_hour(5, 1, 5)); CHECK(!sv::quiet_hour(0, 1, 5));
  CHECK(!sv::quiet_hour(3, 3, 3)); CHECK(!sv::quiet_hour(0, 0, 0));
}

static void test_journal() {
  sv::Journal j{};
  EQ(sv::journal_text(j), "");
  sv::journal_add(j, 1000, 21);
  sv::journal_add(j, 2000, 3700);
  EQ(sv::journal_text(j), "2000:3700;1000:21");                            // новіші попереду
  for (uint32_t i = 0; i < 30; i++) sv::journal_add(j, 5000 + i, i);
  EQ(j[0], (uint32_t) 5029); EQ(j[38], (uint32_t) 5010);                   // лишаються останні 20
  auto when = [](uint32_t ts) { return "t" + std::to_string(ts); };
  sv::Journal one{}; sv::journal_add(one, 77, 125);
  EQ(sv::journal_message_with(one, "Дім", when), "📋 Дім, останні відключення\nt77, не було 2 хв");
  sv::Journal none{};
  EQ(sv::journal_message_with(none, "Дім", when), "📋 Дім: відключень ще не було.");
  std::string five = sv::journal_message_with(j, "Дім", when);
  int lines = 0; for (char c : five) if (c == '\n') lines++;
  EQ(lines, 5);                                                            // не більше п'яти записів
}

static void test_sched_message() {
  const int T = 20261212, M = 20261213;
  EQ(sv::sched_message_at(T, "Дім", false, "192.168.1.50"), "📅 Дім: графік не налаштовано. Оберіть регіон і чергу на сторінці датчика: http://192.168.1.50");
  sv::sched().ok = false;
  EQ(sv::sched_message_at(T, "Дім", true, "x"), "📅 Дім: графік зараз недоступний, спробуйте трохи пізніше.");
  set_sched(day(T, "ScheduleApplies", {{330, 540}, {1140, 1440}}), day(M, "WaitingForSchedule", {}));
  EQ(sv::sched_message_at(0, "Дім", true, "x"), "📅 Дім: графік зараз недоступний, спробуйте трохи пізніше.");
  EQ(sv::sched_message_at(T, "Гараж", true, "x"), "📅 Гараж, відключення за графіком\nСьогодні: 05:30 до 09:00, 19:00 до 24:00\nЗавтра: графіка ще немає");
  set_sched(day(T, "ScheduleApplies", {}), day(M, "EmergencyShutdowns", {}));
  EQ(sv::sched_message_at(T, "Дім", true, "x"), "📅 Дім, відключення за графіком\nСьогодні: відключень немає\nЗавтра: екстрені відключення, графік не діє");
  // учорашній день у відповіді не показуємо
  set_sched(day(20261211, "ScheduleApplies", {{60, 120}}), day(T, "ScheduleApplies", {{700, 800}}));
  EQ(sv::sched_message_at(T, "Дім", true, "x"), "📅 Дім, відключення за графіком\nСьогодні: 11:40 до 13:20");
}

static void test_http_date() {
  EQ(sv::http_date_epoch("Sun, 20 Dec 2026 00:34:05 GMT"), 1797726845LL);
  EQ(sv::http_date_epoch("Thu, 01 Jan 2026 00:00:00 GMT"), 1767225600LL);
  EQ(sv::http_date_epoch("Tue, 29 Feb 2028 12:00:00 GMT"), 1835438400LL);
  EQ(sv::http_date_epoch(""), 0LL);
  EQ(sv::http_date_epoch("Sun, 20 Foo 2026 00:34:05 GMT"), 0LL);
  EQ(sv::http_date_epoch("garbage"), 0LL);
}

static void test_sched_changes() {
  const int T = 20261226, N = 20261227, N2 = 20261228;
  std::array<int, 4> mem = {0, 0, 0, 0};
  // перший запуск: запам'ятати мовчки
  set_sched(day(T, "ScheduleApplies", {{600, 840}}), day(N, "WaitingForSchedule", {}));
  EQ(sv::sched_changes(mem, T), 0);
  EQ(mem[0], T); EQ(mem[2], N);
  // те саме ще раз: тихо
  EQ(sv::sched_changes(mem, T), 0);
  // сьогодні змінилось
  set_sched(day(T, "ScheduleApplies", {{600, 900}}), day(N, "WaitingForSchedule", {}));
  EQ(sv::sched_changes(mem, T), 1);
  EQ(sv::sched_change_message(T, "Дім", 1), "📅 Дім: графік відключень змінився\nСьогодні: 10:00 до 15:00");
  EQ(sv::sched_changes(mem, T), 0);
  // з'явився графік на завтра
  set_sched(day(T, "ScheduleApplies", {{600, 900}}), day(N, "ScheduleApplies", {{0, 240}, {1200, 1440}}));
  EQ(sv::sched_changes(mem, T), 2);
  EQ(sv::sched_change_message(T, "Дім", 2), "📅 Дім: графік відключень змінився\nЗавтра: 00:00 до 04:00, 20:00 до 24:00");
  // скасували все на завтра
  set_sched(day(T, "ScheduleApplies", {{600, 900}}), day(N, "ScheduleApplies", {}));
  EQ(sv::sched_changes(mem, T), 2);
  EQ(sv::sched_change_message(T, "Дім", 2), "📅 Дім: графік відключень змінився\nЗавтра: відключень немає");
  // після півночі: завтра стало сьогодні, новий день мовчки
  set_sched(day(N, "ScheduleApplies", {}), day(N2, "WaitingForSchedule", {}));
  EQ(sv::sched_changes(mem, N), 0);
  EQ(mem[0], N); EQ(mem[2], N2);
  // обидва дні змінились
  set_sched(day(N, "EmergencyShutdowns", {}), day(N2, "ScheduleApplies", {{300, 600}}));
  EQ(sv::sched_changes(mem, N), 3);
  EQ(sv::sched_change_message(N, "Гараж", 3), "📅 Гараж: графік відключень змінився\nСьогодні: екстрені відключення, графік не діє\nЗавтра: 05:00 до 10:00");
  // графік недоступний: нічого не чіпаємо
  auto before = mem; sv::sched().ok = false;
  EQ(sv::sched_changes(mem, N), 0);
  CHECK(mem == before);
  // нова черга (налаштування скидають пам'ять): мовчки
  mem = {0, 0, 0, 0};
  set_sched(day(N, "ScheduleApplies", {{0, 120}}), day(N2, "ScheduleApplies", {}));
  EQ(sv::sched_changes(mem, N), 0);
  CHECK(sv::day_sig(day(N, "ScheduleApplies", {})) != 0);
}

int main(int argc, char **argv) {
  const std::string dir = argc > 1 ? argv[1] : "tests/data";
  test_zoe_line();
  test_zoe_page(dir);
  test_zoe_headers();
  test_yasno(dir);
  test_regions();
  test_krem(dir);
  test_next_outage();
  test_small();
  test_journal();
  test_sched_message();
  test_sched_changes();
  test_http_date();
  std::cout << checked << " checks, " << failed << " failed\n";
  return failed ? 1 : 0;
}
