# Macro Money Counter

A till cash-up helper. Count the till, see how much is over the $150 float to bank, then count what you pulled out to check the drawer balances.

**Live:** https://osalwick.github.io/macro-money-counter/

## Install on a phone

- **iPhone:** open the link in Safari, tap **Share → Add to Home Screen**.
- **Android:** open the link in Chrome, tap **⋮ → Add to Home screen** (or **Install app**).

After the first visit it works fully offline. Counts are saved on the phone as you type.

## How it works

1. **Float count:** count every note and coin in the till (coin rolls and loose coins separately, plus anything counted by machine). The variance over the float is what to bank.
2. **Remaining count:** count the cash pulled out for banking. Sub total + float should equal the float count total. The app suggests which notes and coins to pull, biggest notes first, so the till keeps its change.

Float amount and coin roll values (Australian standard: 5c $2, 10c $4, 20c $4, 50c $10, $1 $20, $2 $50) can be changed in Settings.

## Development

```sh
npm install
npm run dev      # local dev server
npm test         # counting and suggestion logic
npm run build    # production build in dist/
npm run icons    # regenerate app icons from public/logo.svg
```

Pushing to `main` builds and deploys to GitHub Pages automatically.
