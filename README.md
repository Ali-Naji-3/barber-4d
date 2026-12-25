# Ahmad Touza: الهيبة بتبلّش من هون

A scroll film for a barber, set in his own shop. **Scrolling moves time.** Stop and the rain hangs in the air, scroll up and everything runs backwards.

**[Watch it live](https://ahmad-touza.vercel.app)**

![The shop at night](docs/street.jpg)

| | |
|---|---|
| ![Inside the shop](docs/shop.jpg) | ![The chair in pieces](docs/chair.jpg) |
| ![The haircut](docs/cut.jpg) | ![Choosing a cut](docs/studio.jpg) |

## What happens

1. **The street.** The real shopfront in the rain. The lettering is traced from a photo of the sign.
2. **The door**, then **the chair**, which comes apart and goes back together.
3. **The tools.** A clipper opens up to its motor, battery and blades.
4. **The cut.** 59,460 hairs (25,900 on phones), each shortened when the tool reaches it: twelve clipper strokes, then scissors, then the beard.
5. **The barber.** The cut hair rises from the floor and draws his portrait from a real photo.
6. **Your turn.** Start from a ready-made style, then change the fade, the lengths, the beard, the texture (natural, keratin or curly), the way it is combed, the hair colour and the skin tone. Turn the head, move eight weeks forward, save a picture, and send the order by WhatsApp.

## How it works

- **Everything is a function of film time.** Doors, chair, strands, falling hair and portrait take a position and return a pose, so playing backwards costs nothing. See [`src/story.ts`](src/story.ts).
- **The haircut has one definition.** [`src/hair/model.ts`](src/hair/model.ts) holds the lengths, the order of the cut and hair growth. The vertex shader, the skin shading and the page all read from it.
- **Light.** The LED strips light every surface as lines, not points ([`src/film/surfaces.ts`](src/film/surfaces.ts)). The finished room is photographed once at start-up, and chrome and leather reflect that picture.
- **Mirrors and wet ground** are real reflections, rendered again each frame. One reflection never draws the inside of another.
- **Sound** has two layers: a one-minute piano loop behind, and in front of it the sounds of whatever is on screen, from the bell on the door to the clipper. [`src/film/cues.ts`](src/film/cues.ts) maps film time to sound, so they run backwards too. They load right behind the code and join in when they are ready.
- **Opening screen.** It waits for nothing. The logo and its styles come inside the page itself, so the way in is there with the first answer from the server. A still of the first shot ([`tools/poster.mjs`](tools/poster.mjs)) stands in until the film is there. The shop is built first, because the first three chapters need nothing else. The tools, the portrait and the man in the chair arrive while the visitor is already watching. The tap that opens the door also lets the browser play sound.
- **No stutter.** The film is built in short steps, so the page answers a tap at any time. Shaders are built in the background for the target the film draws to, and every shot is drawn once out of sight before anybody reaches it. The shop's big materials share seven programs, because building those is what a phone spends most of its start on.
- **How fast is it here?** Open the site with `?speed` at the end of the address to see how long each step took on that device.
- **Slow devices** get fewer hairs and smaller reflections. They start at a lower resolution, and it drops again if frames take too long.

The shop, chair and tools are built in code. The portrait and the head are baked data files.

## Run it

```bash
npm install
npm run dev
```

```bash
npm test
npm run build
```

Name, address, hours, WhatsApp and Instagram live in [`src/shop.ts`](src/shop.ts). Empty fields stay off the page.

## Credits

The head that gets the haircut is a general model from the [MakeHuman](https://github.com/makehumancommunity/makehuman) base mesh (CC0). It is not a real person. Built with [three.js](https://threejs.org). Fonts: Aref Ruqaa and Readex Pro (OFL). The sound effects are made from scratch by [`tools/sounds.py`](tools/sounds.py). The music was written for this site and is rendered by [`tools/music.py`](tools/music.py) with the [Salamander Grand Piano](https://archive.org/details/SalamanderGrandPianoV3) samples by Alexander Holm ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)). Hair growth uses an average of 0.42 mm a day and differs from person to person.
