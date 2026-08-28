/* eslint-disable no-console */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const catalog = require('../data/dog-breeds.json').breeds;

const unlockBatches = Object.freeze([
  { level: 1, breeds: ['labrador_retriever', 'golden_retriever', 'german_shepherd', 'french_bulldog', 'poodle', 'beagle', 'dachshund', 'chihuahua', 'siberian_husky', 'rottweiler', 'boxer', 'english_bulldog', 'pug', 'dalmatian', 'yorkshire_terrier', 'border_collie'] },
  { level: 3, breeds: ['australian_shepherd', 'pembroke_welsh_corgi', 'shih_tzu', 'pomeranian', 'boston_terrier', 'great_dane', 'cavalier_king_charles_spaniel', 'bernese_mountain_dog', 'jack_russell_terrier'] },
  { level: 5, breeds: ['doberman_pinscher', 'saint_bernard', 'samoyed', 'maltese', 'bichon_frise', 'newfoundland', 'great_pyrenees', 'shiba_inu', 'greyhound', 'american_cocker_spaniel', 'english_springer_spaniel', 'west_highland_white_terrier'] },
  { level: 8, breeds: ['akita', 'alaskan_malamute', 'cane_corso', 'english_mastiff', 'english_cocker_spaniel', 'havanese', 'italian_greyhound', 'whippet', 'staffordshire_bull_terrier', 'american_staffordshire_terrier', 'weimaraner', 'vizsla', 'irish_setter', 'schnauzer', 'german_shorthaired_pointer'] },
  { level: 12, breeds: ['belgian_malinois', 'australian_cattle_dog', 'basset_hound', 'bull_terrier', 'chow_chow', 'chinese_shar_pei', 'collie', 'shetland_sheepdog', 'english_setter', 'rhodesian_ridgeback', 'portuguese_water_dog', 'papillon', 'pekingese', 'scottish_terrier', 'keeshond'] },
  { level: 17, breeds: ['basenji', 'bloodhound', 'airedale_terrier', 'cairn_terrier', 'lhasa_apso', 'norwegian_elkhound', 'old_english_sheepdog', 'soft_coated_wheaten_terrier', 'flat_coated_retriever', 'brittany', 'german_wirehaired_pointer', 'bullmastiff', 'chesapeake_bay_retriever', 'german_pinscher'] },
  { level: 23, breeds: ['cardigan_welsh_corgi', 'belgian_tervuren', 'american_eskimo_dog', 'bearded_collie', 'borzoi', 'saluki', 'finnish_spitz', 'border_terrier', 'irish_terrier', 'tibetan_spaniel', 'japanese_chin', 'chinese_crested'] },
  { level: 30, breeds: ['australian_terrier', 'norwich_terrier', 'japanese_spitz', 'briard', 'clumber_spaniel', 'irish_water_spaniel', 'spinone_italiano', 'american_water_spaniel', 'brussels_griffon', 'afghan_hound', 'rat_terrier'] },
  { level: 37, breeds: ['spanish_water_dog', 'coton_de_tulear', 'dogo_argentino', 'kerry_blue_terrier', 'puli', 'wire_fox_terrier', 'wirehaired_dachshund', 'irish_wolfhound', 'scottish_deerhound', 'dogue_de_bordeaux'] },
  { level: 44, breeds: ['bouvier_des_flandres', 'groenendael', 'akita_american', 'bolognese', 'blue_picardy_spaniel', 'norfolk_terrier', 'lowchen', 'sealyham_terrier', 'glen_of_imaal_terrier'] },
  { level: 50, breeds: ['dandie_dinmont_terrier', 'sussex_spaniel', 'basset_fauve_de_bretagne', 'otterhound', 'barbet', 'kooikerhondje', 'schapendoes'] },
]);

const catalogById = new Map(catalog.map((breed) => {
  const id = breed.breed_id || breed.breed;
  return [id, { id, name: breed.breed_name || breed.breed || id }];
}));
const assignedIds = unlockBatches.flatMap((batch) => batch.breeds);
const uniqueAssignedIds = new Set(assignedIds);
const missingFromAssignments = [...catalogById.keys()].filter((id) => !uniqueAssignedIds.has(id));
const unknownAssignments = [...uniqueAssignedIds].filter((id) => !catalogById.has(id));

if (catalogById.size !== 129) throw new Error(`Expected 129 catalog breeds, found ${catalogById.size}.`);
if (assignedIds.length !== uniqueAssignedIds.size) throw new Error('A breed is assigned to more than one progress rank.');
if (missingFromAssignments.length) throw new Error(`Unassigned breeds: ${missingFromAssignments.join(', ')}`);
if (unknownAssignments.length) throw new Error(`Unknown breed assignments: ${unknownAssignments.join(', ')}`);

const progressRanks = {};
unlockBatches.forEach((batch) => {
  batch.breeds.forEach((breedId) => {
    progressRanks[breedId] = batch.level;
  });
});

fs.writeFileSync(path.join(root, 'data', 'breed-progress-ranks.json'), `${JSON.stringify(progressRanks, null, 2)}\n`);

const lines = [
  '# DoggyDex Progress Rank Reference',
  '',
  'Firestore source of truth: `breeds/{breedId}.progress_rank`.',
  '',
  '`progress_rank` is the trainer level at which a breed becomes eligible for quiz selection.',
  '',
];
let totalAvailable = 0;
unlockBatches.forEach((batch) => {
  totalAvailable += batch.breeds.length;
  lines.push(`## Level ${batch.level} — ${batch.breeds.length} new breeds (${totalAvailable} total)`, '');
  lines.push('| Breed | Breed ID |', '|---|---|');
  batch.breeds.forEach((breedId) => {
    lines.push(`| ${catalogById.get(breedId).name} | \`${breedId}\` |`);
  });
  lines.push('');
});

fs.writeFileSync(path.join(root, 'docs', 'progress-rank-reference.md'), `${lines.join('\n')}\n`);

const orderedBreedLines = [
  'DoggyDex Breeds by Unlock Level',
  '================================',
  '',
];
unlockBatches.forEach((batch) => {
  orderedBreedLines.push(`Level ${batch.level}`);
  batch.breeds.forEach((breedId) => {
    orderedBreedLines.push(`${catalogById.get(breedId).name} - Level ${batch.level}`);
  });
  orderedBreedLines.push('');
});

fs.writeFileSync(
  path.join(root, 'docs', 'breeds-by-unlock-level.txt'),
  `${orderedBreedLines.join('\n')}\n`,
);
console.log(`Generated explicit progress ranks for ${assignedIds.length} breeds.`);
