# Пакує portal/index.html у components/captive_portal/captive_index.h (gzip)
import gzip,pathlib
d=pathlib.Path(__file__).parent
b=gzip.compress((d/'index.html').read_bytes(),9)
arr=',\n'.join(', '.join('0x%02X'%x for x in b[i:i+16]) for i in range(0,len(b),16))
(d.parent/'components/captive_portal/captive_index.h').write_text(
 '#pragma once\n// Згенеровано portal/build.py з portal/index.html — не редагувати вручну\n#include "esphome/core/hal.h"\nnamespace esphome::captive_portal {\nconstexpr uint8_t INDEX_GZ[] PROGMEM = {\n'+arr+'};\n}  // namespace esphome::captive_portal\n',encoding='utf-8')
print('gz bytes',len(b))
