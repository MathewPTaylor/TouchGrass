export const challenges = {
  tree: {
    name: 'Tree', target: 'a tree', emphasis: 'tree', group: 'Plants', level: 'Easy', icon: 'tree-deciduous', image: 'oak',
    description: 'Look for a trunk, branches and a canopy. The tree on your street is a good place to start.',
    tip: 'Try photographing the whole tree, then look closely at a leaf. Its shape can help tell one species from another.',
    summary: 'Trees are perennial plants with woody stems. Their leaves use sunlight to make sugars, and their trunks transport water and store carbon.',
    habitat: 'Woodlands, parks, gardens and city streets.',
    fact: 'Living trees and dead wood provide homes and food for fungi, insects, birds and many other organisms.',
    source: 'https://www.woodlandtrust.org.uk/trees-woods-and-wildlife/british-trees/',
  },
  bird: {
    name: 'Bird', target: 'a bird', emphasis: 'bird', group: 'Birds', level: 'Easy', icon: 'bird', image: 'robin',
    description: 'Look up, listen for a call and see what lands nearby.',
    tip: 'Stand still and listen for a minute. A bird’s call can give away where it’s perched.',
    summary: 'Birds are warm-blooded vertebrates with feathers. Their beaks, feet and wings reflect how they feed and move through their habitats.',
    habitat: 'Gardens, coastlines, grasslands, woodland and cities.',
    fact: 'Feathers help birds stay warm, repel water and, in many species, fly.',
    source: 'https://www.rspb.org.uk/birds-and-wildlife',
  },
  grass: {
    name: 'Grass', target: 'some grass', emphasis: 'grass', group: 'Plants', level: 'Easy', icon: 'sprout',
    description: 'Find a patch of grass and get close enough to see the blades.',
    tip: 'Look at the tips of the tallest stems. You might find tiny flowers or the seeds they leave behind.',
    summary: 'Grasses are flowering plants in the family Poaceae. Most have narrow leaves with parallel veins and stems divided by joints.',
    habitat: 'Meadows, lawns, road verges, wetlands and prairies.',
    fact: 'Wheat, rice and maize all belong to the grass family.',
    source: 'https://www.britannica.com/plant/Poaceae',
  },
  flower: {
    name: 'Flower', target: 'a flower', emphasis: 'flower', group: 'Plants', level: 'Easy', icon: 'flower-2',
    description: 'Find a bloom in a garden, a park or a crack in the pavement.',
    tip: 'Keep the centre of the flower in focus. Petals, leaves and the centre all offer clues to its identity.',
    summary: 'A flower is the reproductive structure of a flowering plant. Its shape, colour and scent can help move pollen between plants.',
    habitat: 'Gardens, meadows, woodland edges and many other habitats.',
    fact: 'Some flowers rely on wind to carry their pollen. Others attract animals with nectar, scent or colour.',
    source: 'https://www.britannica.com/science/flower',
  },
  moss: {
    name: 'Moss', target: 'some moss', emphasis: 'moss', group: 'Plants', level: 'Medium', icon: 'leaf',
    description: 'Check a shaded wall, a log or the base of a tree for a tiny green cushion.',
    tip: 'Get right down to the surface. A close photo can reveal the tiny shoots that give moss its texture.',
    summary: 'Mosses are small plants that lack the vascular tissues found in trees and ferns. Many absorb water across their surfaces.',
    habitat: 'Damp bark, rocks, soil, logs and walls.',
    fact: 'Mosses reproduce with spores, which are often released from little capsules on stalks.',
    source: 'https://www.britannica.com/plant/moss-plant',
  },
  butterfly: {
    name: 'Butterfly', target: 'a butterfly', emphasis: 'butterfly', group: 'Insects', level: 'Hard', icon: 'bug',
    description: 'Watch a sunny patch of flowers for a visitor with patterned wings.',
    tip: 'Try a sheltered, sunny spot. Wait for a butterfly to land, then photograph it from where you are.',
    summary: 'Butterflies are insects with four scale-covered wings. They develop from an egg into a caterpillar, then a pupa and finally an adult.',
    habitat: 'Grasslands, gardens, woodland clearings and field margins.',
    fact: 'The patterns on a butterfly’s wings come from thousands of tiny scales.',
    source: 'https://butterfly-conservation.org/butterflies',
  },
  fungus: {
    name: 'Fungus', target: 'a fungus', emphasis: 'fungus', group: 'Fungi', level: 'Medium', icon: 'umbrella', image: 'chanterelle',
    description: 'Look along a fallen branch, a tree stump or damp ground for a mushroom.',
    tip: 'Photograph the mushroom where it grows. Include its cap, stem and surroundings if you can.',
    summary: 'A mushroom is the fruiting body of some fungi. The main body often grows out of sight as a network of filaments called mycelium.',
    habitat: 'Soil, dead wood, woodland floors and grassland.',
    fact: 'Many fungi trade water and minerals for sugars with living plant roots.',
    source: 'https://www.britannica.com/science/fungus',
  },
  fern: {
    name: 'Fern', target: 'a fern', emphasis: 'fern', group: 'Plants', level: 'Medium', icon: 'leaf', image: 'fern',
    description: 'Look for a green plant with feathery fronds in a shady spot.',
    tip: 'Photograph a whole frond. Small brown spots on the underside can be clusters of spore-producing structures.',
    summary: 'Ferns are vascular plants with leaves called fronds. They reproduce by spores rather than flowers or seeds.',
    habitat: 'Woodland, rocky areas, gardens and other sheltered sites.',
    fact: 'Many fern fronds unfurl from a tightly rolled coil as they grow.',
    source: 'https://www.britannica.com/plant/fern',
  },
};

export const species = {
  oak: {
    name: 'English oak', latin: 'Quercus robur', category: 'tree', image: 'oak',
    summary: 'The English oak is a long-lived deciduous tree native to much of Europe. Its rounded leaf lobes and acorns on long stalks are useful identification features.',
    habitat: 'Woodlands, hedgerows, parks and open pasture.',
    fact: 'English oaks support hundreds of insect species. Their acorns feed animals including jays and squirrels.',
    source: 'https://www.woodlandtrust.org.uk/trees-woods-and-wildlife/british-trees/a-z-of-british-trees/english-oak/',
  },
  robin: {
    name: 'European robin', latin: 'Erithacus rubecula', category: 'bird', image: 'robin',
    summary: 'A small songbird with an orange-red face and breast. It often searches leaf litter and bare soil for invertebrates.',
    habitat: 'Gardens, parks, hedgerows and woodlands.',
    fact: 'Both male and female robins sing to defend their territories.',
    source: 'https://www.rspb.org.uk/birds-and-wildlife/robin',
  },
  bracken: {
    name: 'Bracken fern', latin: 'Pteridium aquilinum', category: 'fern', image: 'fern',
    summary: 'Bracken is a widespread fern with large, divided fronds. Its underground stems, called rhizomes, help it spread into large patches.',
    habitat: 'Heathlands, open woodlands, hillsides and moorland.',
    fact: 'New fronds emerge in coils in spring and often turn copper-brown in autumn.',
    source: 'https://www.woodlandtrust.org.uk/trees-woods-and-wildlife/plants/ferns/bracken/',
  },
  chanterelle: {
    name: 'Golden chanterelle', latin: 'Cantharellus cibarius', category: 'fungus', image: 'chanterelle',
    summary: 'Golden chanterelles are woodland fungi with funnel-shaped caps and blunt ridges that run down the stem.',
    habitat: 'Woodlands, often near the roots of beech, oak or birch.',
    fact: 'Chanterelles live in partnership with tree roots, exchanging minerals and water for sugars.',
    source: 'https://www.first-nature.com/fungi/cantharellus-cibarius.php',
  },
  daisy: {
    name: 'Common daisy', latin: 'Bellis perennis', category: 'flower',
    summary: 'The common daisy is a low-growing plant with a yellow centre ringed by white ray florets.',
    habitat: 'Lawns, pastures and short grassland.',
    fact: 'What looks like one daisy flower is a flower head made up of dozens of tiny florets.',
    source: 'https://www.wildlifetrusts.org/wildlife-explorer/wildflowers/daisy',
  },
};

export const samples = ['robin', 'bracken', 'chanterelle'].map((id) => ({
  id: 'example-' + id,
  category: species[id].category,
  speciesId: id,
  image: species[id].image,
  state: 'example',
}));

export const breakTargets = ['bird', 'grass', 'flower', 'moss', 'butterfly', 'fungus', 'fern', 'tree'];

export function dateKey(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

export function dayFromKey(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}
