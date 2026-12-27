title: Product promo
summary: Turns a website into a 20 to 30 second ad with its real screens, colours and words
needs: A website
start: Make a promo for

Make a product promo of 20 to 30 seconds from a website.

**Get the real material first.** If the user gave no address, no screenshots and no attached files, ask for the address and stop. Otherwise use the capture_site tool, or run `site capture ADDRESS` in the video's folder (the program is on your PATH, or at KIT/bin/site). It saves screenshots, the logo, pictures, colours and words in `edit/site/`. Then look at `screen-1.jpg` and two or three others. If the capture fails, ask the user for screenshots. Never draw a made-up version of their product.

**Find the message.** Write one sentence: who it is for and what gets better for them. Everything in the video supports it. Use the site's own claims, shortened. Never add a number, customer, quote, price, rating or feature that isn't on the site.

**Shape:**

| Part | Length | What it does |
|---|---|---|
| Hook | 2 to 3s | The promise or the problem in 2 to 6 words, filling the frame. Not the product's name. |
| Reveal | 4 to 5s | The product itself, large: BrowserScroll with `edit/site/page.jpg` and the address, or PhoneTilt with an app's screenshot. |
| Three reasons | 3s each | One benefit each, 2 to 5 words, next to the part of the real screen that proves it. |
| Proof | 3s | A number or quote from the site, with BigCount or QuoteLight. Leave this part out if the site has none. |
| End | 3 to 4s | EndCard with the logo or name, one short line and the address. |

**Rules:**

- Use the site's background, text and accent colours for the whole video, and the font the capture names. Give them to the first shot, and use the same ones in your own scenes.
- Make the three reasons yourself, each with a different layout. Show a close-up of a real screenshot, never a whole page too small to read. Put the picture in a frame with `overflow: hidden` that fills at least half of the video, bleeding off an edge if you like, set its `width` to 2 to 3 times the frame's, place it with `left` and `top` so the right part shows, and move it slowly with `x`, `y` or `scale`. Highlight the part you are talking about with a ring or a brighter patch.
- Skip any screen with a cookie notice, a pop-up or an empty area. If the page is dark, keep the video dark.
- Look at the logo before you use it. If it is too small, wrong or hard to see on the background, write the name instead.
- Two or three ready-made shots, one or two transitions. No sound under 0.2 volume or over 0.5.
- For a vertical video, the reveal is PhoneTilt or a tall crop of the page, not a small browser window.
- If the user wants a voice or a script, write a storyboard with the same parts first, and stop for their approval.

When you finish, list the claims you used and where on the site each one is, so the user can check them.
