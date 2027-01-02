import { linear } from 'react-native-reanimated';

/** Passes its place a little and settles, as --mo-snap in the drawing. */
export const SNAP = linear(0, 0.063, 0.203, 0.368, 0.528, 0.667, 0.779, 0.863, 0.924, 0.965, 0.991, 1.005, 1.013, 1.015, 1.015, 1.013, 1.01, 1.008, 1.006, 1.004, 1.002, 1.001, 1.001, 1, 1, 1, 1);
/** Settles without passing it, as --mo-glide. */
export const GLIDES = [0, 0.04, 0.132, 0.244, 0.359, 0.468, 0.564, 0.647, 0.717, 0.775, 0.823, 0.861, 0.891, 0.915, 0.935, 0.949, 0.961, 0.97, 0.977, 0.983, 0.987, 0.99, 0.992, 0.994, 0.996, 0.997, 1] as const, GLIDE = linear(...GLIDES);
