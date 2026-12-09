/**
 * Starting menu: [category, [[name, description, priceCents, emoji, prepMinutes], ...]].
 * Plain data with no Node imports, so the React demo build can reuse it too.
 */
export const SEED_MENU = [
  ['Starters', [
    ['Qutab with greens', 'Thin griddled flatbread filled with fresh herbs, served with sumac and yogurt.', 450, '🫓', 8],
    ['Lentil soup', 'Red lentil soup with lemon, mint butter and toasted bread.', 380, '🥣', 5],
    ['Shepherd salad', 'Tomato, cucumber, onion and parsley with olive oil and pomegranate sauce.', 400, '🥗', 5],
  ]],
  ['Mains', [
    ['Shah plov', 'Saffron rice baked in a crispy lavash crust with lamb, chestnuts and dried fruit.', 1400, '🍛', 20],
    ['Grape-leaf dolma', 'Grape leaves stuffed with minced lamb and rice, garlic yogurt on the side.', 950, '🍃', 15],
    ['Dushbara', 'Tiny lamb dumplings in a clear broth with dried mint and vinegar.', 700, '🥟', 12],
  ]],
  ['Grill', [
    ['Lula kebab', 'Hand-minced lamb on a skewer, grilled over charcoal, with onion and sumac.', 1100, '🍢', 18],
    ['Chicken kebab', 'Marinated chicken thigh skewers with grilled tomatoes and lavash.', 1050, '🍗', 18],
    ['Grilled vegetables', 'Charcoal-grilled eggplant, pepper and tomato with fresh herbs.', 600, '🫑', 12],
  ]],
  ['Desserts', [
    ['Pakhlava', 'Layered pastry with walnuts, saffron and honey syrup.', 350, '🍯', 3],
    ['Shakarbura', 'Crescent pastry with sweet almond filling and hand-pinched pattern.', 300, '🥐', 3],
    ['Ice cream', 'Two scoops: vanilla and pistachio.', 400, '🍨', 3],
  ]],
  ['Drinks', [
    ['Black tea with thyme', 'Pot of Lankaran tea with fresh thyme, served with jam.', 250, '🫖', 4],
    ['Ayran', 'Chilled salted yogurt drink.', 200, '🥛', 2],
    ['Fresh lemonade', 'Lemon, mint and tarragon.', 350, '🍋', 4],
  ]],
];
