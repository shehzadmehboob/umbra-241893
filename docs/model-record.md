# Weather model record

- **Predicts:** the chance that a station has a usable sky. It does not predict a disappearance.
- **Data:** 120 synthetic nights for 12 stations (1,440 rows).
- **Inputs:** cloud / 100, humidity / 100, wind / 25, in that order. Station names are not used, so a new site gets a forecast from its weather alone.
- **Method:** logistic regression, 160 passes, rate 0.025, zero start, no random seed.
- **Split:** fit 1 to 75, choose on 76 to 90, refit on 1 to 90, report once on 91 to 120.
- **Recreate:** `npm run train -- --check` (tolerance 1e-9).
- **Missing or impossible weather:** refused, naming the station and reading. Nothing is filled in.

| Model | Development Brier | Final Brier (360 rows) |
|---|---:|---:|
| Constant | 0.2493 | 0.2526 |
| Logistic (in use) | 0.1747 | 0.1755 |
| Cloud-band table | 0.1854 | 0.1892 |

**Bias:** in all five bands the logistic forecast is above the observed fraction on nights 91 to 120. Those nights are harder: 45% were usable, against 52% in training.

**Sample size:** one station has only 30 final nights, about six per band. One night then moves a band by about 17 points, so station-level calibration is weak evidence.

**Effect on the decision:** the trained model picks Bannu, Chitral, Dadu, Jhelum, Kaghan. The constant forecast picks Bannu, Dadu, Gul, Indus, Jhelum. Cloudy Indus (32%) is replaced by Kaghan (89%).

**Do not use** for real telescopes. No real site or season was sampled.
