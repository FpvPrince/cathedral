# Cathedral

A haunted gothic cathedral in your terminal. Real 3D, drawn with nothing but coloured characters.

![The figures come closer when the lights go out](media/closer.gif)

You can fly through it or walk around on your own. Figures in hoods stand along the nave. They never move while you look at them.

![Midnight, blood moon and golden dawn](media/hours.png)

## Quick start

You need [Node.js](https://nodejs.org) 18 or newer. There is nothing else to install.

**Windows**

1. Click **Code**, then **Download ZIP**, and unpack it.
2. Double-click `cathedral.cmd`. It opens full screen.

**Any system**

```
git clone https://github.com/FpvPrince/cathedral.git
cd cathedral
node cathedral.js
```

## Make it sharp

The picture is made of characters, so small text means a sharp picture. Make the window as large as you can, then make the text smaller:

| Terminal | Smaller text |
|---|---|
| Windows Terminal, most Linux terminals | Ctrl and minus |
| macOS terminals | Cmd and minus |

If it starts to stutter, go one or two steps back. The program also lowers the detail on its own when your computer cannot keep up.

## Keys

| Key | What it does |
|---|---|
| W A S D | Walk |
| Arrows | Look around |
| R, F | Rise, sink |
| Space | Back to the flight |
| T | Switch between blocks and letters |
| C | Change the hour |
| Q or Esc | Quit |

## Options

```
node cathedral.js --text      draw with letters instead of blocks
node cathedral.js --hour 2    1 midnight, 2 blood moon, 3 golden dawn
node cathedral.js --calm      the figures stay where they are
node cathedral.js --help      show all options
```

## The figures

- They stand still while you can see them.
- Look away, or lose them behind a column, and they come closer.
- Sometimes the torches fail. Do not trust the dark.
- Walk right up to one and they all go back to their places.

If you only want a quiet walk, use `--calm`.

## How it works

![The same view drawn with letters](media/letters.png)

There are no 3D models and no graphics library. The whole building is one function that returns the distance from any point to the nearest stone. For every spot on the screen the program sends out a ray, steps along it until it hits something, and works out the light there: torches, moonlight through stained glass, reflections in the marble floor.

Each character cell shows four spots at once, using block characters such as `▛` and `▞` with two colours. Only the cells that changed are sent to the terminal. The rays are shared between all processor cores, so the program keeps your processor busy while it runs.

Everything is in one file, [`cathedral.js`](cathedral.js). Good places to start changing things:

| Look for | To change |
|---|---|
| `HOURS` | Colours of the moon, fire, fog, glass and eyes |
| `PATH` | The route of the flight |
| `map` | The building itself |
| `figures` | The shape of the figures |
| `creep` | How they move |

## Problems

**The colours look wrong or there are only a few of them.** Your terminal needs 24-bit colour. Windows Terminal, iTerm2, Kitty, Alacritty, WezTerm and GNOME Terminal have it. The old Windows console and older versions of the macOS Terminal do not draw it well.

**There are thin lines between the blocks.** That comes from the font or the line spacing. Set the line spacing to 1, or press T for letters.

**It is slow.** Make the window smaller or the text larger.

Made and tested on Windows 11 with Windows Terminal. It uses only standard Node.js, so it should run on macOS and Linux too, but it has not been tested there yet.

## Photosensitivity

The torches flicker, and from time to time the lights go out. Use `--calm` to turn the blackouts off.

## License

MIT. Do what you like with it.
