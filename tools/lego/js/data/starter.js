// Sets the tool knows without a server: numbers, names, years, pieces, ages, box pictures and booklet ids as shown on
// LEGO's public building instructions pages (read 2026-12-27, German edition). OWNED go into a new collection.
// [id, name, German name, year, pieces, age, box picture (path below IMG), booklet ids]
const IMG = "https://imageresizer.prod.dbix.i.lego.com/legocdn/live/cdn/cs/catalog/assets/";
const ROWS = [
  ["60419", "Police Prison Island", "Polizeistation auf der Gefängnisinsel", 2024, 980, 7, "blt77915d4ebaae6a9c/1/60419_Box1_v29.png", "6492957 6492958 6492959 6492960 6492961"],
  ["60317", "Police Chase at the Bank", "Banküberfall mit Verfolgungsjagd", 2022, 915, 7, "blt3c96d1b1b11e7d73/1/60317_Box1_v29.png", "6404613 6404618 6404622 6404627 6404632"],
  ["60316", "Police Station", "Polizeistation", 2022, 668, 6, "blt8d0251ee532eb5e7/1/60316_Box1_v29.png", "6607930 6607931 6607932"],
  ["60418", "Police Mobile Crime Lab Truck", "Polizeitruck mit Labor", 2024, 674, 7, "bltde4db13f7789c1c8/1/60418_Box1_v29.png", "6492736 6492737"],
  ["60417", "Police Speedboat and Crooks' Hideout", "Polizeischnellboot und Ganovenversteck", 2024, 311, 6, "bltd32657d76600b155/1/60417_Box1_v29.png", "6492733 6492734 6492735"],
  ["60415", "Police Car and Muscle Car Chase", "Verfolgungsjagd mit Polizeiauto und Muscle Car", 2024, 213, 6, "bltc1b0dd9801959448/1/60415_box1_v29.png", "6492732"],
  ["60372", "Police Training Academy", "Polizeischule", 2023, 823, 6, "bltac558bdaae58e33d/1/60372_Box1_v29.png", "6488675 6447031 6447034 6447039 6447046"],
  ["60370", "Police Station Chase", "Ausbruch aus der Polizeistation", 2023, 172, 4, "blt41adf9aedf2e84c3/1/60370_Box1_v29.png", "6489918 6449555 6449557 6449559"],
  ["60130", "Prison Island", "Polizeiquartier auf der Gefängnisinsel", 2016, 754, 6, "blt73e05caddc5ae132/1/LEGO_60130_box1_in_1488.png", "6201421 6150451 6201433 6201438 6154804 6201448"],
  ["60312", "Police Car", "Polizeiauto", 2022, 94, 5, "blt526cd3ceaae8d660/1/60312_Box1_v29.png", "6607928"],
  ["60320", "Fire Station", "Feuerwache", 2022, 540, 6, "blt996524c5f3784973/1/60320_Box1_v29.png", "6400453 6400455 6400457"],
  ["60373", "Fire Rescue Boat", "Feuerwehrboot", 2023, 144, 5, "blte5026fadbdcd083c/1/60373_Box1_v29.png", "6501853 6447013"],
  ["60337", "Express Passenger Train", "Personen-Schnellzug", 2022, 764, 7, "blt87545df2f4a8bd9e/1/60337_Box1_v29.png", "6607939 6607938 6607936 6607937"],
  ["60367", "Passenger Airplane", "Passagierflugzeug", 2023, 913, 7, "blt16eda0966ece8cce/1/60367_Box1_v29.png", "6493761 6478016 6478017 6478018"],
  ["60351", "Rocket Launch Center", "Raumfahrtzentrum", 2022, 1010, 7, "blt46750b42443dbd15/1/60351_Box1_v29.png", "6447680 6404769 6404771 6404773"],
];
export const STARTER = ROWS.map(([id, name, nameDe, year, pieces, age, img, books]) => ({ id, name, nameDe, year, pieces, age, theme: "City", img: IMG + img, books: books.split(" ") }));
/** Dennis 2026-12-27: #60419 and similar models, plus #60317. */
export const OWNED = ["60419", "60317", "60316", "60418", "60417", "60415", "60372", "60370", "60130", "60312"];
