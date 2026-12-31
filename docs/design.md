# Look and feel

Dark slate pages, charcoal panels, large tight headings and one bright lime for the
thing to do next. The colours and classes are defined in `src/app/globals.css`.

- **Font:** Inter, in every size. Headings are medium weight, not bold.
- **Colours:** `page` behind everything, `surface` for panels, `raised` for fields and hover,
  `turf` (lime) for main actions and links, `muted` for secondary text, `danger` for errors.
  Text on lime is always `night`, never white.
- **Headings:** `.display` on the home page only, `.title` for page titles, `.heading` inside
  panels, `.label` for small capitals.
- **Panels:** `.card`. Links that use it change colour on hover without extra classes.
- **Buttons:** `.button` is lime, once per panel where possible. Add `.button-light` (white),
  `.button-quiet` (black) or `.button-danger` (red) for the rest.
- **Icons and top bar:** `src/components/icons.tsx` and `src/components/site-bar.tsx`.
- **Width:** pages sit in a column. A page whose `<main>` has `data-wide` fills the screen.
- **Home picture:** `src/app/(site)/hero.jpg`, from a photo by Jannes Glas on
  [Unsplash](https://unsplash.com/photos/cuhQcfp3By4), free to use under the Unsplash License.
  Flipped, toned to match the site, and the maker's name on the ball softened.
