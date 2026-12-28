# @tuja/pwa-icons

`src/render-app-icons.mjs` renders the icons of Finance, Assistant, Trips, Paper Fund, Buddy and Agents. Each icon is one 3D object on a tile in the app's own colour. Run `pnpm --filter @tuja/pwa-icons icons` after you change an object, a colour or a size, and commit the files that it writes into the apps.

To change a tile colour, edit `APPS` in the script. The objects have a transparent background, so they stay as they are.

`src/generate-hashed-icons.mjs` is separate. It copies the icons of `apps/web`, which are a photo.

## Make a new object

An image model made the objects in `objects/`, in the style of the cards on the design-system overview. Attach two or three of `apps/web/src/design-system/tile-illustrations/*.png` as style references, and ask for:

- one chunky object, as a photoreal product render, with soft studio light from the top left and the camera at a three-quarter angle from slightly above;
- only satin champagne gold, frosted translucent glass and warm graphite, with gold or glass for the main form;
- a square image with a fully transparent background, and no floor, shadow or text;
- two or three large, simple forms.

Choose an object that a person can tell from the others by its outline alone at 40px, because all of them share the same materials. Trim the image, scale its longer side to 1024px, and save it as `objects/<app>.webp`.
