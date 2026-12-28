# Centurion: Defender of Rome (DOS, version 1.00A): file formats

All numbers are little-endian. Verified against the running game in DOSBox.

**CENTURIO.EXE** is LZEXE 0.90 packed. The program uses the PLINK86 overlay linker.

**OVL0.OVL** holds five code overlays, then the data segment. Overlays load at CS:B0E0.

| File offset | Size | Contents |
|---|---|---|
| 0000 | 09A0 | start-up, title sequence, manual question |
| 09A0 | 3550 | land battles |
| 3EF0 | 12B0 | gladiators |
| 51A0 | 33B0 | chariot races, ending |
| 8550 | 2EA0 | naval battles |
| B3F0 | 10 | padding |
| B400 | CC00 | data segment (strings, tables, fonts, initial state) |

**\*.DIR** is a list of 20-byte entries: u32 offset, u16 size, 13-byte name, u8 flags.
Flag 80 = compressed, flag 40 = single image. **\*.DAT** starts with `CA CA D0 D0`.
`M*` archives are for MCGA/VGA and `E*` for EGA; the port reads the `M*` set.

**Compression** is LZSS: 4096-byte window filled with spaces, write position FEE, flag bytes read
from bit 0, 1 = literal, 0 = two bytes (12-bit position, 4-bit length + 3).
Compressed data is preceded by its u32 unpacked size.

**Image header:** u16 width, i16 hotspot x, i16 hotspot y, u8 bytes per row, u8 height,
u8 transparent colour, u8 remap table. `.CBM` entries keep the first 10 bytes in the file.
`*HDR.LZW` sheets have 14-byte headers, ending in u16 pixel offset + 2 and a u16 segment.

**Pixels** are 4 bits each, high nibble first. Each goes through a 16-byte remap table at
DS:60C0 + 16 * table to give a VGA colour. `WORLD.LZW` and `GALLEYS.LZW` are plain 320x200x8.

**CMAP.BIN** is the VGA palette: 250 colours, 6 bits per channel.

**Map regions:** DS:3A96 has 200 row pointers. Each row is {u8 region, u8 run length} pairs.
0-26 provinces, 27-36 seas, FF borders, FE the indomitable village.

**Saved games** (`0.CSV`-`8.CSV`) and **NEWGAME.LZW** are the memory blocks listed at DS:5BDE
({u16 address, u16 length}), back to back. The first is a version string, the second the description.

**Clock:** 1193182 / 3FFF = 72.8 ticks per second.

**Music** (`CN*.LZW`): u16 offset of the first event; at 22, nine bytes giving each AdLib voice the part it plays.
Events are MIDI-like: a status byte (high nibble command, low nibble part), its data, then the wait in ticks.
The status byte may be left out when it repeats. 90 note on, 80 note off, C0 instrument, E0 pitch bend, others skipped,
FC 80 back to the start, FC anything else end. The song table is at DS:3EF0 ({u16 name, u16 archive}).

**ADLIB.LZW** is a loadable driver by itself. Its tables: 14 note frequencies, 14F program to instrument, 167 instrument
pointers (12 bytes each: modulator 20 40 60 80, carrier 20 40 60 80, C0, transpose, modulator E0, carrier E0),
34A and 353 operator offsets, 380 drum notes, 389 drum pitches, 392 drum instruments.

**Chariots** are linked lists of 16-byte sprite nodes in the data segment, rooted at DS:83CC. The record is described in `src/races.js`.
