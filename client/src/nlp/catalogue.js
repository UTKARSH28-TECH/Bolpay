// Product catalogue. Kept separate from the parser so it can later be loaded from MongoDB.
// Aliases are common spoken/ASR variants. They are NOT exhaustive; add more as testing shows gaps.
// The product `name` is always treated as an alias too.
export const CATALOGUE = [
  { id: "parle-g", name: "Parle-G", price: 10, aliases: ["parle g", "parle ji", "parle", "parle-g", "parle gee"] },
  { id: "good-day", name: "Good Day", price: 10, aliases: ["good day", "goodday"] },
  { id: "tea", name: "Tea", price: 10, aliases: ["tea", "chai"] },
  { id: "coffee", name: "Coffee", price: 15, aliases: ["coffee", "kofi"] },
  { id: "samosa", name: "Samosa", price: 15, aliases: ["samosa", "samose", "samsa"] },
  { id: "kachori", name: "Kachori", price: 15, aliases: ["kachori", "kachauri"] },
  { id: "water", name: "Water", price: 20, aliases: ["water", "paani", "pani"] },
  { id: "coke", name: "Coke", price: 40, aliases: ["coke", "coca cola", "coca-cola"] },
  { id: "chips", name: "Chips", price: 20, aliases: ["chips", "chip"] },
  { id: "maggi", name: "Maggi", price: 30, aliases: ["maggi", "maggie"] },
  { id: "biscuit", name: "Biscuit", price: 5, aliases: ["biscuit", "biskut", "biscut"] }
];
