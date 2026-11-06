import { FLOWER_BY_LATIN } from '../catalog.js';

// These conservative MVP thresholds are a product policy, not a calibrated
// probability of botanical correctness. Keep ALL model labels in competition.
// Development calibration on the initial 22 public photos; subsequently tested
// on separate, untouched additional photos. See docs/recognition-validation.md.
export const POLICY = Object.freeze({ minScore: 0.75, minMargin: 0.30, minMean: 0.80 });

export function decideRecognition(views) {
  const unknown = reason => ({ status: 'unknown', reason, candidate: null, diagnostics: { views, policy: POLICY } });
  if (!Array.isArray(views) || views.length !== 2) return unknown('invalid-result');
  for (const view of views) {
    if (!Array.isArray(view) || !view.length || view.some(p => typeof p.label !== 'string' || !Number.isFinite(p.score) || p.score < 0 || p.score > 1)) return unknown('invalid-result');
  }
  const sorted = views.map(view => [...view].sort((a, b) => b.score - a.score));
  const leaders = sorted.map(view => view[0]);
  const flower = FLOWER_BY_LATIN.get(leaders[0].label.toLowerCase());
  if (!flower) return unknown('outside-catalog');
  if (leaders[0].label !== leaders[1].label) return unknown('inconsistent-views');
  if (leaders.some(p => p.score < POLICY.minScore)) return unknown('low-score');
  if (sorted.some(view => view.length < 2 || view[0].score - view[1].score < POLICY.minMargin)) return unknown('ambiguous');
  const score = (leaders[0].score + leaders[1].score) / 2;
  if (score < POLICY.minMean) return unknown('low-mean');
  return { status: 'match', candidate: { ...flower, score }, diagnostics: { views, policy: POLICY } };
}
