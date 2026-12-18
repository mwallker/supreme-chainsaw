// Single palette for the elements: damage floats, projectiles, coats and skill icons all read from here.
export const ELEMENT_COLOR = Object.freeze({
  physical: '#ffffff',
  fire: '#ff7a2e',
  frost: '#9fe3ff',
  shock: '#f5e663',
  poison: '#8ee05a',
  nature: '#7ddc6a',
  wind: '#dff1ff',
  earth: '#c9b48a',
  oil: '#8a6d3b',
  water: '#4aa3df',
});
export const elementColor = (el, fallback = '#fff') => ELEMENT_COLOR[el] || fallback;
