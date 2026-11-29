function rank(embedding, groups) {
  return Object.entries(groups).map(([id, prompts]) => {
    const scores = prompts.map((prompt) => prompt.reduce((sum, weight, i) => sum + weight * embedding[i], 0));
    scores.sort((a, b) => b - a);
    return { id, score: (scores[0] + scores[1]) / 2 };
  }).sort((a, b) => b.score - a.score);
}

export function identify(raw, labels, category) {
  const norm = Math.sqrt(raw.reduce((sum, value) => sum + value * value, 0));
  const embedding = raw.map((value) => value / norm);
  const ranked = rank(embedding, labels.categories);
  const best = ranked[0];
  const match = ranked.find((candidate) => candidate.id === category);
  const margin = best.score - ranked[1].score;
  let verdict = 'uncertain';
  if (best.id === category && best.score >= .18 && margin >= .016) verdict = 'match';
  if (best.id !== category && best.score >= .19 && margin >= .015 && best.score - match.score >= .025) verdict = 'different';

  let speciesId;
  const candidates = labels.candidates[category];
  if (verdict === 'match' && candidates) {
    const [specific, different] = rank(embedding, candidates);
    if (specific.id !== 'other' && specific.score >= .265 && specific.score - different.score >= .03) {
      speciesId = specific.id;
    }
  }
  return { verdict, best: best.id, speciesId };
}
