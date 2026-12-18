# Scratch Text

Scratch Text is a small Polish, line-based language for controlling a sprite. Preview mode uses an isolated sprite preview; Scratch VM mode controls the selected sprite in the currently loaded TurboWarp project. It is not a replacement for Scratch blocks.

## Example

```text
KIEDY KLIKNIĘTO ZIELONĄ FLAGĘ
POWTÓRZ 10 RAZY
    PRZESUŃ O 10 KROKÓW
    OBRÓĆ O 15 STOPNI
KONIEC
```

Select a `.tw` file, choose **Preview** or **Scratch VM** as the run target, and press **Run**. Use **Stop** to interrupt execution. Scratch VM mode uses the selected sprite, or the first available sprite if the Stage is selected. The green-flag line is accepted as an entry marker; pressing Run starts the text script.

## Instructions

| Instruction | Meaning |
| --- | --- |
| `PRZESUŃ O 10 KROKÓW` | Move forward |
| `OBRÓĆ O 15 STOPNI` | Turn clockwise |
| `USTAW X NA 50` | Set horizontal position |
| `USTAW Y NA -20` | Set vertical position |
| `IDŹ DO X 40 Y -25` | Set both coordinates |
| `USTAW KIERUNEK NA 90` | Set direction |
| `ZMIENIAJ X O 10` / `ZMIENIAJ Y O 10` | Change coordinates |
| `USTAW ROZMIAR NA 120` | Set size in percent |
| `ZMIENIAJ ROZMIAR O 10` | Change size |
| `ZMIENIAJ KIERUNEK O 15` | Change direction |
| `USTAW ZMIENNĄ punkty NA 0` | Create or set a numeric variable |
| `ZMIENIAJ ZMIENNĄ punkty O 1` | Change a variable |
| `USTAW ZMIENNĄ startX NA X` | Copy a sprite property or another variable |
| `POWIEDZ "Wynik: {punkty}"` | Insert a variable value into speech text |
| `POKAŻ` / `UKRYJ` | Show or hide the sprite |
| `POWIEDZ "Cześć"` | Display a speech bubble and log the text |
| `POWIEDZ "Cześć" PRZEZ 2 SEKUNDY` | Display speech for two seconds |
| `CZEKAJ 1 SEKUNDĘ` | Wait |
| `CZEKAJ AŻ punkty >= 10` | Wait until a condition becomes true (30-second timeout) |

Direction follows Scratch conventions: 0° points up, 90° right, 180° down, and 270° left.

## Blocks

Use `KONIEC` to close a block. Blocks can be nested. `POWTARZAJ AŻ` checks its condition before each iteration, so its body may run zero times. `CZEKAJ AŻ` checks every 50 ms, refreshes sprite properties and existing Scratch variables from the live VM, and can be interrupted with Stop.

```text
POWTÓRZ 3 RAZY
    PRZESUŃ O 10 KROKÓW
KONIEC

JEŻELI X > 20
    POWIEDZ "Jestem po prawej"
W PRZECIWNYM RAZIE
    POWIEDZ "Jestem po lewej"
KONIEC

USTAW ZMIENNĄ licznik NA 0
POWTARZAJ AŻ licznik >= 3
    ZMIENIAJ ZMIENNĄ licznik O 1
KONIEC
CZEKAJ AŻ X >= 100
```

Conditions support `X`, `Y`, `ROZMIAR`, `KIERUNEK`, and variables on either side of the comparison, with `>`, `<`, `>=`, `<=`, `==`, and `!=`. Variable assignment and change commands can also read another variable or sprite property. A variable first read without being set has the value `0`. In Preview mode, variables exist only for that run. In Scratch VM mode, each variable is created or reused as a scalar variable on the selected sprite (or an existing Stage variable with the same name is reused), so Scratch blocks can read and change it too. Cloud variables are not modified.

Lines starting with \`#\` are comments. A hash inside a quoted speech string is treated as text. Strings support \`"\` for quotes, \`\\\` for backslashes, \`\n\` for a new line, \`\r\` for carriage return, and \`\t\` for a tab.

## Runtime limits

- Up to 1,000 repetitions per loop.
- Up to 10,000 executed instructions per run.
- Up to 100 variables per run; variable names are limited to 32 characters.
- Wait, wait-until, and speech durations are limited to 30 seconds. Wait-until checks are polled every 50 ms and can be cancelled with Stop.
- Keyboard event scripts, sound playback, clones, and automatic conversion to Scratch blocks are not implemented yet.
- Python files are editable but are not executed by this runtime.
