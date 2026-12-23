# ArousalHUD

Shows your character's Arousal and Will from Sex Attributes on the Fallout 4 HUD.

**[Download the latest release](https://github.com/Jack-O-Drama/Jacks-Arousal-HUD/releases/latest)** · [LoversLab page](https://www.loverslab.com/files/file/53727-arousalhud/) · [Nexus Mods page](https://www.nexusmods.com/fallout4/mods/112739)

![Vertical layout filling from 0 to 100](Media/Arousal_HUD_fill.gif)

![Horizontal layout](Media/Arousal_HUD_horizontal.gif)

- Liquid Arousal bar with a heart that beats faster at 40, 70 and 90, plus a pressure effect at 100
- Will bar, which can be turned off
- Optional Self-Esteem and Spirit bars, plus Trauma and Intoxication icons that show only while active
- Horizontal or vertical layout, each with its own position
- Two styles: the default liquid look, or a vanilla style with flat bars like the HP and AP bars
- Color presets, custom RGB or Match Game HUD for the whole HUD, extra stats included, plus scale, opacity and auto hide
- Read only: it never changes your Sex Attributes values
- Light plugin (ESL flagged)

## Requirements

- F4SE
- HUDFramework
- Mod Configuration Menu (MCM)
- Sex Attributes (FPAttributes.esp)

Developed on Fallout 4 1.10.163. Users report it also works on 1.11.221 and 1.11.240 (Next Gen).

## Install

Install with your mod manager, enable JacksArousalHUD.esp and load a save. The options are in MCM under Jack's Arousal HUD.

The extra stats are off by default. Turn them on in MCM under Extra Stats. Trauma and Intoxication are levels from 0 to 5, shown as one dot per level.

If you use FallUI HUD, let its HUDMenu.swf win over the one from HUDFramework.

### Colors

The game tints everything on the HUD with the HUD color from its settings, this HUD included. Match Game HUD always takes that color. The other presets and Custom RGB look as intended only when the game HUD color is white; with any other color, the two mix.

### Optional: hide the Sex Attributes HUD icons

Sex Attributes shows some of its effects as status icons in the bottom right of the HUD: a bed for Arousal, a biohazard for Trauma and the drunk icon for Intoxication, among others. The optional `JacksArousalHUD_HideSAIcons.esp` removes those icons. The effects do not change and still show in the Pip-Boy, next to Spirit and Willpower.

Load it after FPAttributes.esp. It is made for Sex Attributes 2.8.0, so check for an update when Sex Attributes updates.

## Troubleshooting

- **No bars:** close all menus and wait a few seconds. A message tells you if HUDFramework or Sex Attributes is missing.
- **Still nothing:** in MCM, open Maintenance and press Refresh Widget, then Debug Information.
- **See the effects at 100:** in Maintenance, press Preview at 100% and close the menu. Stop Preview goes back to the real value.

## Uninstall

Turn off Enable HUD in MCM, save, then remove the mod.

## Building

You need Node.js, the Creation Kit with its script sources unpacked (`Data/Scripts/Source/Base`), and these files, which belong to their authors and are not included here:

- `HUDFramework.psc`, from the HUDFramework developer kit
- `MCM.psc`, from Mod Configuration Menu

Put both in a folder named `References` at the root of this repository, then run:

```
node Source/build-widget.cjs
node Source/build-plugin.cjs
BUILD.bat
```

The first two commands write the SWF, the ESP and the MCM files to `Build/MO2`. To rebuild the optional icon patch, run `node Source/build-sa-patch.cjs "path\\to\\FPAttributes.esp"`; it writes to `Build/Patch`. `BUILD.bat` compiles the script, runs the offline checks and creates the ZIP in `Build`. If the game is not in the default Steam folder, pass its path: `BUILD.bat "D:\Games\Fallout 4"`.

The Creation Kit compiler writes your Windows user name, computer name and folder path into the `.pex`. Keep that in mind before sharing a build.

## Credits

- HUDFramework, Mod Configuration Menu and Sex Attributes belong to their authors

## License

[MIT](LICENSE). You can reuse, port or translate this mod as long as you keep the copyright notice.
