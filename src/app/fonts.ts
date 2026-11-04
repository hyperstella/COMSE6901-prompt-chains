import { Instrument_Sans, Instrument_Serif } from "next/font/google";

/** Headlines, the same face Treendr uses. */
export const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  weight: "400",
  style: ["normal", "italic"],
  subsets: ["latin"],
});

/** Everything else. */
export const instrument = Instrument_Sans({
  variable: "--font-instrument",
  subsets: ["latin"],
});
