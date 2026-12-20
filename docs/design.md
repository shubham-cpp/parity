# Design

The colours, the font and the sizes are defined once, in [`packages/ui/src/tokens.ts`](../packages/ui/src/tokens.ts).
Ant Design and our own CSS both read them from there. CSS uses them as variables, such as `var(--teal)`. Styles that
several pages share are in [`apps/web/src/app.css`](../apps/web/src/app.css), and each page has its own file for the
rest.

## What the values mean

| Value                              | Use                                                                     |
| ---------------------------------- | ----------------------------------------------------------------------- |
| `ink`, `body`, `soft`              | Text: what matters most, normal text, and labels                        |
| `ground`, `tray`                   | The page, and the area behind a document or a quiet note                |
| `fill`, `fill-hover`, `fill-press` | Tabs, switches and quiet buttons                                        |
| `line`, `control`                  | Thin lines between things, and the edge of something that can be used   |
| `teal` and its variants            | The main action, links, and what is chosen                              |
| `mark`                             | Yellow. Only behind the policy's own words                              |
| `good`, `bad`, `unsure`            | The state of a cover. Each has a `-tint` to go behind it                |
| `r-control`, `r-card`, `r-tray`    | Corners: 8, 14 and 20 pixels                                            |
| `fast`, `move`                     | 140 ms for a change of colour, 300 ms for something that opens or moves |
| `small`, `text`                    | The two sizes below normal text, with their line height                 |

## Rules

1. **One main button in a view.** It is teal. All others have an outline or look like a link. In a list of values, it is
   the Confirm button of the first open one, and it does not follow the pointer.
2. **Yellow is what the policy says.** Nothing else is yellow. In a list where the words already agree with the values,
   only the row that the agent points at, opens or reaches with the keyboard is yellow.
3. **Lines first, then space, then a box.** Things that belong together share one thin edge, with thin lines inside it.
   There are no boxes in boxes, no dashed edges, and no thick or coloured sides.
4. **Three weights:** 400, 500 and 560. To make something stand out, make it darker first, and larger only after that.
5. **A state is always in words.** The icon and the colour only repeat it. An arrow points the way the amount went, so
   a higher deductible points up. A step has a tick only when nothing is missing there.
6. **Easy to hit and to read.** A control is at least 44 pixels high. Text has a contrast of at least 4.5:1, and the edge
   of a field at least 3:1. Where people use a finger, text in a field is at least 16 pixels, or the phone zooms in.
7. **Motion explains.** Nothing lifts when the pointer is over it, and nothing moves for people who ask for less motion.
8. **Focus has one look.** A teal ring of 2 pixels, 3 pixels away. A field gets a teal edge and a soft tint instead.
9. **Nothing jumps while a page loads.** The frame of the start page is in the styles that load first, and so is the font.
10. **The coloured light is only on the start page.** It is a decoration, so screen readers skip it.

The strip of blocks shows all covers of a quote, the worst first. A lost cover is empty, a reduced one is half full, an
unclear one is hatched, and a better one is green. The words beside it say the same.

The client's page does not load Ant Design, so that it opens fast on a phone. It uses the same values and shared styles.
