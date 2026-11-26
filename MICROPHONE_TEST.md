# BolPay — Microphone test sheet

**Status: not yet tested.** Real speech could not be tested during development (the microphone is blocked there). Typed tests do not show how well the browser hears.

## Before you start
1. Chrome or Edge, with internet, at http://localhost:5173.
2. Add these products (unit in brackets), with the aliases shown. Add the Hindi aliases too, or Hindi mode will not find them.

| Product (unit) | Aliases |
|---|---|
| Parle-G (packet) | parle g, पारले जी |
| Maggi (packet) | मैगी |
| Biscuit (packet) | biskut, बिस्कुट |
| Sugar (kg) | cheeni, चीनी |
| Rice (kg) | chawal, चावल |
| Potato (kg) | aloo, आलू |
| Paneer (kg) | पनीर |
| Flour (kg) | aata, आटा |
| Tomato (kg) | tamatar, टमाटर |
| Milk (L) | doodh, दूध |
| Eggs (piece) | anda, अंडा |
| Water (bottle) | paani, पानी |

Give Maggi a stock of 4 so phrase 19 shows a warning.

## How to record
Say the phrase, tap stop, and copy **exactly** what appears under "Last heard".
- If "Last heard" is wrong, it is a **browser** error.
- If "Last heard" is right but the bill is wrong, it is a **BolPay** error.

Do the list once in **English (India)** and once in **Hindi (India)**.

| # | Say | Expected | English mode: last heard | OK? | Hindi mode: last heard | OK? |
|---|---|---|---|---|---|---|
| 1 | 10 Parle-G aur 5 Maggi add kar do | Parle-G 10, Maggi 5 | | | | |
| 2 | 2 Maggi add karo | Maggi 2 | | | | |
| 3 | 3 packet Maggi de do | Maggi 3 | | | | |
| 4 | Aadha kilo cheeni | Sugar 0.5 kg | | | | |
| 5 | Ek kilo chawal | Rice 1 kg | | | | |
| 6 | Do kilo aloo add kar do | Potato 2 kg | | | | |
| 7 | 250 gram paneer | Paneer 0.25 kg | | | | |
| 8 | Dedh litre doodh | Milk 1.5 L | | | | |
| 9 | Dhai kilo aata | Flour 2.5 kg | | | | |
| 10 | Pone kilo tamatar | Tomato 0.75 kg | | | | |
| 11 | Ek dozen anda | Eggs 12 | | | | |
| 12 | Gyarah biscuit packet | Biscuit 11 | | | | |
| 13 | Bees bottle paani | Water 20 | | | | |
| 14 | Maggi aur Parle G add kar do | both under review | | | | |
| 15 | 5 parle g aur 2 parle g | Parle-G 7 | | | | |
| 16 | 2 kilo cheeni aur aadha kilo cheeni | Sugar 2.5 kg | | | | |
| 17 | 1.5 litre milk aur 500 ml milk | Milk 2 L | | | | |
| 18 | 5 unknown product add karo | one unknown item | | | | |
| 19 | 10 Maggi add kar do | Maggi 10 with stock warning | | | | |
| 20 | 5 packet Maggi, 2 kilo cheeni, aur 3 bottle paani bill bana do | Maggi 5, Sugar 2 kg, Water 3 | | | | |

Tap **Clear bill** between phrases.

Browser and version: ________  Microphone: ________  Surroundings (quiet / shop noise): ________
