"""Перевірка комірок пам'яті налаштувань. Запуск після збірки:
    python tests/check_keys.py [.esphome/build/svitlo/src/main.cpp]

ESPHome рахує ключ комірки з назви налаштування, і українські літери в ньому не розрізняє:
лишається по суті довжина назви. Два налаштування з однаковим ключем затирають одне одного.
Тому нове налаштування, яке щось зберігає, отримує в назві латинську позначку: «Тихі години (quiet)».
"""
import codecs
import collections
import re
import sys

STORING = {"switch", "text", "number", "select"}

# Назви з уже випущених прошивок. Перейменувати означає стерти це налаштування в людей після оновлення.
RELEASED = [
    "Перевіряти оновлення", "Пароль сторінки", "Telegram: токен бота", "Telegram: Chat ID",
    "Назва місця", "Графік: черга", "Графік: регіон", "Поріг просідання",
]


def main() -> int:
    bad = 0
    yaml = open("svitlo.yaml", encoding="utf-8").read()
    names = set(re.findall(r'^\s+name: "([^"]+)"', yaml, re.M))
    for n in RELEASED:
        if n not in names:
            print(f"FAIL: у svitlo.yaml немає налаштування «{n}» з випущених прошивок")
            bad += 1

    path = sys.argv[1] if len(sys.argv) > 1 else ".esphome/build/svitlo/src/main.cpp"
    src = open(path, encoding="utf-8").read()
    by_key = collections.defaultdict(list)
    for m in re.finditer(r'App\.register_(\w+)\(\w+, ESPHOME_PSTR\("((?:[^"\\]|\\.)*)"\), (\d+)', src):
        kind, raw, key = m.groups()
        name = codecs.decode(raw, "unicode_escape").encode("latin1").decode("utf-8")
        by_key[key].append((kind, name))
    if len(by_key) < 10:
        print(f"FAIL: у {path} знайдено лише {len(by_key)} налаштувань, перевірка не спрацювала")
        return 1
    shared = 0
    for key, items in by_key.items():
        if len(items) < 2:
            continue
        storing = [i for i in items if i[0] in STORING]
        if len(storing) > 1:
            print(f"FAIL: одна комірка пам'яті на кілька налаштувань: {storing}")
            bad += 1
        else:
            shared += 1
    total = sum(len(v) for v in by_key.values())
    print(f"keys: {total} entities, {shared} harmless shared keys, {bad} problems")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
