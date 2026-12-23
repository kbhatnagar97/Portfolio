// The weather of the race: dry, or rain on a wet track. One value for the page: the visitor's choice sets it before the
// lights, the tyres' grip, the road's surface, the sky and the spray all read it.
import type { TWeather } from '../contracts';
import { SURFACE_UNIFORMS } from '../world/surface';

/** Share of the dry grip a wet road leaves. */
export const WET_GRIP = 0.76;

export const weather = {
  kind: 'dry' as TWeather,
  wet: 0, // water on the road, 0..1
  rain: 0, // rain in the air, 0..1
  grip: 1, // what every car's grip is scaled by
};

const listeners = new Set<() => void>();

export const setWeather = (kind: TWeather) => {
  weather.kind = kind;
  const wet = kind === 'wet';
  weather.wet = wet ? 1 : 0;
  weather.rain = wet ? 1 : 0;
  weather.grip = wet ? WET_GRIP : 1;
  SURFACE_UNIFORMS.uWet.value = weather.wet;
  SURFACE_UNIFORMS.uRain.value = weather.rain;
  for (const listener of listeners) listener();
};

/** Called at once and on every change; returns the unsubscribe. */
export const onWeather = (listener: () => void) => {
  listeners.add(listener);
  listener();
  return () => {
    listeners.delete(listener);
  };
};
