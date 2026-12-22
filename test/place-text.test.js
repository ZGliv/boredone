import test from "node:test";
import assert from "node:assert/strict";
import { streetOf } from "../src/city/placeText.js";

test("a street is never only a house number, a floor or a district numeral", () => {
  const street = {
    "161, Sajik-ro, Jongno-gu": "161, Sajik-ro", "79, rue de Varenne": "79, rue de Varenne", "XIV, Állatkerti körút 9-11": "Állatkerti körút 9-11",
    "No. 656, East Renmin Ave": "No. 656, East Renmin Ave", "3F, Kalvertoren, Singel 457": "Kalvertoren", "219-1, boulevard Saint-Benoît Est": "219-1, boulevard Saint-Benoît Est",
    "79": "", "XIV": "", "16/12, Near Airtel Office": "", "No. 18, 1F, Culture Center": "",
    "800 Vinial Street": "800 Vinial Street", "Via Bolzano, 7": "Via Bolzano, 7", "46 6th St": "46 6th St", "between 5th Avenue and Craig": "", "": "",
  };
  for (const [address, out] of Object.entries(street)) assert.equal(streetOf(address), out, address);
});
