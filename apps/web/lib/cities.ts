/**
 * Cities and towns of Nicaragua that store owners pick from, by department.
 * The API takes any name, so a town missing here can still be typed in
 * ("Otra ciudad"); add it here when it comes up.
 */
export const nicaraguaCities: { department: string; cities: string[] }[] = [
  {
    department: "Managua",
    cities: [
      "Managua",
      "Ciudad Sandino",
      "El Crucero",
      "Mateare",
      "San Rafael del Sur",
      "Ticuantepe",
      "Tipitapa",
      "Villa El Carmen",
    ],
  },
  {
    department: "Masaya",
    cities: ["Masaya", "Catarina", "Masatepe", "Nindirí", "Niquinohomo"],
  },
  { department: "Granada", cities: ["Granada", "Nandaime"] },
  { department: "Carazo", cities: ["Jinotepe", "Diriamba", "San Marcos"] },
  { department: "Rivas", cities: ["Rivas", "San Juan del Sur", "Tola"] },
  { department: "León", cities: ["León", "La Paz Centro", "Nagarote"] },
  {
    department: "Chinandega",
    cities: ["Chinandega", "Chichigalpa", "Corinto", "El Viejo", "Somotillo"],
  },
  { department: "Estelí", cities: ["Estelí", "Condega"] },
  { department: "Madriz", cities: ["Somoto"] },
  { department: "Nueva Segovia", cities: ["Ocotal", "Jalapa"] },
  {
    department: "Matagalpa",
    cities: ["Matagalpa", "Río Blanco", "San Ramón", "Sébaco"],
  },
  { department: "Jinotega", cities: ["Jinotega"] },
  { department: "Boaco", cities: ["Boaco", "Camoapa"] },
  { department: "Chontales", cities: ["Juigalpa", "Acoyapa", "Santo Tomás"] },
  { department: "Río San Juan", cities: ["San Carlos"] },
  {
    department: "Costa Caribe Norte",
    cities: ["Bilwi", "Rosita", "Siuna", "Waspam"],
  },
  {
    department: "Costa Caribe Sur",
    cities: ["Bluefields", "Corn Island", "El Rama", "Nueva Guinea"],
  },
];

const knownCities = new Set(
  nicaraguaCities.flatMap((group) => group.cities.map((city) => city)),
);

/** Whether `city` is one of the listed names (else it was typed in). */
export function isListedCity(city: string): boolean {
  return knownCities.has(city);
}
