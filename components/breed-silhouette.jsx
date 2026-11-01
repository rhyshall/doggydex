import { memo } from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

// Visual anatomy only: body length/depth, leg length, ears, tail, muzzle.
// These profiles never determine eligibility or discovery.
const PROFILES = {
  'rough_collie': [43,23,20,"fold","low",14],
  'schapendoes': [42,26,16,"long","low",8],
  'groenendael': [39,24,22,"point","low",11],
  'bluetick_coonhound': [44,21,24,"long","up",11],
  'canadian_eskimo': [43,28,18,"point","curl",10],
  'great_swiss_mountain_dog': [46,27,20,"drop","low",9],
  'griffon_nivernais': [42,23,24,"long","up",12],
  'neapolitan_mastiff': [47,31,15,"fold","low",6],
  'nova_scotia_duck_tolling_retriever': [38,22,18,"fold","low",9],
  'rat_terrier': [32,16,21,"point","up",7],
  'anatolian_shepherd_dog': [45,25,26,"fold","curl",10],
  'mudi': [34,22,20,"point","curl",8],
  'azawakh': [32,14,32,"drop","low",10],
  'catahoula_leopard_dog': [43,21,23,"drop","low",10],
  'xoloitzcuintli': [36,16,25,"point","low",9],
  'kai_ken': [37,23,20,"point","curl",9],
  'hokkaido': [36,25,18,"point","curl",8],
  'australian_kelpie': [38,17,24,"point","low",10],
  'boykin_spaniel': [36,22,17,"long","short",8],
  'english_pointer': [40,18,27,"drop","low",12],
  'gordon_setter': [44,23,24,"long","low",11],
  'leonberger': [47,30,20,"drop","low",10],
  'miniature_pinscher': [28,14,23,"point","up",7],
  'schipperke': [29,25,14,"point","short",6],
  'swedish_vallhund': [45,22,10,"point","curl",9],
  'Afghan Hound': [43, 19, 22, 'long', 'curl', 10],
  'Airedale Terrier': [40, 17, 23, 'fold', 'up', 12],
  'Akita': [39, 23, 19, 'point', 'curl', 8],
  'American Akita': [42, 25, 19, 'point', 'curl', 9],
  'Alaskan Malamute': [44, 25, 17, 'point', 'curl', 9],
  'American Cocker Spaniel': [35, 22, 15, 'long', 'up', 6],
  'American Eskimo Dog': [35, 23, 16, 'point', 'curl', 7],
  'American Staffordshire Terrier': [39, 24, 17, 'fold', 'low', 7],
  'American Water Spaniel': [40, 21, 16, 'long', 'low', 9],
  'Australian Cattle Dog': [40, 21, 17, 'point', 'low', 9],
  'Australian Shepherd': [42, 23, 17, 'fold', 'short', 9],
  'Australian Terrier': [43, 17, 12, 'point', 'up', 8],
  'Barbet': [40, 24, 18, 'long', 'curl', 9],
  'Basenji': [34, 16, 24, 'point', 'curl', 8],
  'Basset Fauve de Bretagne': [48, 19, 10, 'drop', 'up', 10],
  'Basset Hound': [49, 23, 9, 'long', 'up', 11],
  'Beagle': [39, 20, 17, 'drop', 'up', 9],
  'Bearded Collie': [45, 24, 16, 'long', 'low', 10],
  'Belgian Malinois': [38, 17, 24, 'point', 'low', 11],
  'Belgian Tervuren': [40, 23, 21, 'point', 'low', 10],
  'Bernese Mountain Dog': [45, 25, 18, 'drop', 'low', 9],
  'Bichon Frise': [32, 24, 13, 'round', 'curl', 5],
  'Bloodhound': [44, 24, 19, 'long', 'low', 12],
  'Blue Picardy Spaniel': [43, 21, 21, 'long', 'low', 10],
  'Bolognese': [30, 25, 12, 'round', 'curl', 5],
  'Border Collie': [43, 19, 20, 'fold', 'low', 10],
  'Border Terrier': [37, 17, 18, 'fold', 'up', 7],
  'Borzoi': [44, 16, 27, 'fold', 'low', 14],
  'Boston Terrier': [29, 21, 20, 'point', 'short', 3],
  'Bouvier des Flandres': [43, 28, 16, 'fold', 'short', 10],
  'Boxer': [36, 24, 23, 'fold', 'short', 5],
  'Briard': [44, 25, 19, 'long', 'low', 11],
  'Brittany': [36, 18, 23, 'drop', 'short', 8],
  'Brussels Griffon': [29, 21, 15, 'fold', 'up', 3],
  'Bull Terrier': [38, 22, 18, 'point', 'low', 12],
  'Bullmastiff': [40, 28, 17, 'fold', 'low', 5],
  'Cairn Terrier': [37, 21, 12, 'point', 'up', 7],
  'Cane Corso': [43, 27, 21, 'fold', 'short', 7],
  'Cardigan Welsh Corgi': [49, 21, 9, 'point', 'low', 9],
  'Cavalier King Charles Spaniel': [36, 19, 16, 'long', 'low', 5],
  'Chesapeake Bay Retriever': [43, 22, 21, 'drop', 'low', 10],
  'Chihuahua': [28, 15, 18, 'point', 'curl', 4],
  'Chinese Crested': [31, 13, 23, 'point', 'up', 7],
  'Chinese Shar-Pei': [35, 26, 17, 'fold', 'curl', 8],
  'Chow Chow': [35, 29, 14, 'point', 'curl', 5],
  'Clumber Spaniel': [47, 25, 11, 'long', 'low', 7],
  'Collie': [43, 23, 20, 'fold', 'low', 14],
  'Coton de Tulear': [38, 24, 10, 'round', 'curl', 5],
  'Dachshund': [51, 17, 8, 'drop', 'low', 11],
  'Dalmatian': [41, 19, 24, 'drop', 'low', 9],
  'Dandie Dinmont Terrier': [47, 20, 9, 'round', 'up', 8],
  'Doberman Pinscher': [37, 19, 27, 'fold', 'short', 12],
  'Dogo Argentino': [42, 25, 21, 'fold', 'low', 8],
  'Dogue de Bordeaux': [44, 29, 15, 'fold', 'low', 5],
  'English Bulldog': [36, 29, 10, 'fold', 'short', 3],
  'English Cocker Spaniel': [38, 20, 17, 'long', 'up', 9],
  'English Mastiff': [46, 29, 20, 'fold', 'low', 6],
  'English Setter': [44, 19, 23, 'long', 'low', 11],
  'English Springer Spaniel': [40, 21, 21, 'long', 'up', 9],
  'Finnish Spitz': [34, 19, 21, 'point', 'curl', 10],
  'Flat-Coated Retriever': [44, 20, 21, 'drop', 'low', 12],
  'French Bulldog': [30, 25, 12, 'point', 'short', 3],
  'German Pinscher': [35, 18, 24, 'fold', 'up', 10],
  'German Shepherd': [45, 20, 22, 'point', 'low', 12],
  'German Shorthaired Pointer': [40, 18, 26, 'drop', 'up', 11],
  'German Wirehaired Pointer': [42, 21, 24, 'drop', 'up', 12],
  'Glen of Imaal Terrier': [45, 24, 9, 'fold', 'up', 8],
  'Golden Retriever': [44, 23, 19, 'drop', 'low', 10],
  'Great Dane': [40, 23, 29, 'fold', 'low', 10],
  'Great Pyrenees': [46, 28, 18, 'drop', 'low', 9],
  'Greyhound': [40, 15, 29, 'fold', 'low', 13],
  'Groenendael (Belgian Sheepdog)': [39, 24, 22, 'point', 'low', 11],
  'Havanese': [37, 24, 11, 'long', 'curl', 5],
  'Irish Setter': [43, 19, 25, 'long', 'low', 12],
  'Irish Terrier': [37, 17, 24, 'fold', 'up', 11],
  'Irish Water Spaniel': [38, 24, 23, 'long', 'low', 11],
  'Irish Wolfhound': [46, 21, 28, 'fold', 'low', 13],
  'Italian Greyhound': [31, 12, 28, 'fold', 'low', 9],
  'Jack Russell Terrier': [37, 17, 17, 'fold', 'up', 8],
  'Japanese Chin': [28, 22, 14, 'long', 'curl', 2],
  'Japanese Spitz': [34, 24, 17, 'point', 'curl', 8],
  'Keeshond': [36, 28, 15, 'point', 'curl', 7],
  'Kerry Blue Terrier': [37, 22, 22, 'fold', 'up', 11],
  'Kooikerhondje': [39, 20, 18, 'long', 'low', 8],
  'Labrador Retriever': [43, 23, 20, 'drop', 'low', 9],
  'Lhasa Apso': [43, 26, 9, 'long', 'curl', 5],
  'Lowchen': [34, 22, 16, 'round', 'up', 6],
  'Maltese': [33, 24, 11, 'long', 'curl', 4],
  'Newfoundland': [47, 29, 16, 'drop', 'low', 8],
  'Norfolk Terrier': [34, 20, 11, 'fold', 'up', 6],
  'Norwegian Elkhound': [36, 25, 17, 'point', 'curl', 9],
  'Norwich Terrier': [33, 20, 12, 'point', 'up', 6],
  'Old English Sheepdog': [40, 29, 16, 'long', 'short', 8],
  'Otterhound': [45, 26, 22, 'long', 'up', 12],
  'Papillon': [29, 17, 18, 'butterfly', 'curl', 5],
  'Pekingese': [35, 27, 8, 'long', 'curl', 2],
  'Pembroke Welsh Corgi': [46, 20, 10, 'point', 'short', 9],
  'Pomeranian': [28, 27, 11, 'point', 'curl', 5],
  'Poodle': [34, 20, 26, 'round', 'up', 11],
  'Portuguese Water Dog': [39, 24, 20, 'round', 'curl', 9],
  'Pug': [29, 25, 13, 'fold', 'curl', 2],
  'Puli': [35, 28, 12, 'long', 'curl', 6],
  'Rhodesian Ridgeback': [42, 21, 24, 'fold', 'low', 10],
  'Rottweiler': [40, 27, 20, 'fold', 'low', 8],
  'Saint Bernard': [46, 29, 18, 'drop', 'low', 7],
  'Saluki': [38, 14, 28, 'long', 'low', 12],
  'Samoyed': [39, 28, 17, 'point', 'curl', 8],
  'Schapendoes (Dutch Sheepdog)': [42, 26, 16, 'long', 'low', 8],
  'Schnauzer': [35, 21, 21, 'fold', 'up', 12],
  'Scottish Deerhound': [45, 19, 28, 'fold', 'low', 13],
  'Scottish Terrier': [41, 24, 9, 'point', 'up', 12],
  'Sealyham Terrier': [42, 23, 10, 'fold', 'up', 10],
  'Shetland Sheepdog': [39, 24, 17, 'fold', 'low', 12],
  'Shiba Inu': [33, 20, 19, 'point', 'curl', 8],
  'Shih Tzu': [36, 26, 10, 'long', 'curl', 3],
  'Siberian Husky': [40, 23, 21, 'point', 'curl', 10],
  'Soft Coated Wheaten Terrier': [38, 24, 20, 'fold', 'up', 10],
  'Spanish Water Dog': [37, 25, 19, 'round', 'short', 8],
  'Spinone Italiano': [43, 24, 23, 'long', 'low', 12],
  'Staffordshire Bull Terrier': [35, 26, 13, 'fold', 'low', 6],
  'Sussex Spaniel': [46, 24, 10, 'long', 'low', 8],
  'Tibetan Spaniel': [33, 22, 12, 'long', 'curl', 3],
  'Vizsla': [39, 17, 26, 'drop', 'up', 10],
  'Weimaraner': [42, 20, 26, 'drop', 'low', 11],
  'West Highland White Terrier': [34, 23, 12, 'point', 'up', 7],
  'Whippet': [36, 13, 27, 'fold', 'low', 11],
  'Wire Fox Terrier': [34, 18, 22, 'fold', 'up', 12],
  'Wirehaired Dachshund': [50, 20, 8, 'drop', 'low', 12],
  'Yorkshire Terrier': [31, 24, 11, 'point', 'up', 5],
};

const PROFILE_IDS = Object.fromEntries(Object.entries(PROFILES).map(([name, profile]) => [
  name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''), profile,
]));

// Larger contour details survive at thumbnail size; never rely on coat markings.
const TRAITS = {
  lean: /greyhound|whippet|borzoi|saluki|deerhound|azawakh/,
  beard: /schnauzer|airedale|wire|scottish_terrier|sealyham|glen_of_imaal|brussels|irish_terrier|kerry_blue|spinone|griffon_nivernais/,
  shaggy: /bearded_collie|briard|old_english|schapendoes|puli|lhasa|shih_tzu|maltese|havanese|yorkshire|coton|pekingese/,
  ruff: /chow|pomeranian|samoyed|keeshond|eskimo|spitz|collie|tervuren|groenendael|malamute|leonberger|schipperke/,
  feather: /retriever|setter|spaniel|saluki|borzoi|papillon|kooiker/,
  heavy: /mastiff|bordeaux|bulldog|rottweiler|saint_bernard|newfoundland|cane_corso/,
};

export const BreedSilhouette = memo(function BreedSilhouette({ name, color = '#44392F', width = 54, height = 44 }) {
  const profileId = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const [length, depth, legs, ears, tail, muzzle] = PROFILES[name] || PROFILE_IDS[profileId] || [40, 21, 20, 'drop', 'low', 9];
  const back = 67 - length;
  const top = 59 - legs - depth;
  const belly = top + depth;
  const head = Math.max(12, top - 8);
  const lean = TRAITS.lean.test(profileId);
  const beard = TRAITS.beard.test(profileId);
  const shaggy = TRAITS.shaggy.test(profileId);
  const ruff = TRAITS.ruff.test(profileId);
  const feather = TRAITS.feather.test(profileId);
  const heavy = TRAITS.heavy.test(profileId);
  const poodle = profileId === 'poodle';
  const earHeight = /chihuahua|corgi|french_bulldog|papillon/.test(profileId) ? 17 : /chow|pomeranian|malamute/.test(profileId) ? 7 : 11;
  const legWidth = lean ? 3 : heavy ? 8 : 5;
  const earPaths = {
    point: profileId === 'french_bulldog'
      ? `M62 ${head + 3} L61 ${head - 10} Q65 ${head - 21} 69 ${head - 10} L71 ${head + 3} Z`
      : `M62 ${head + 2} L63 ${head - earHeight} L74 ${head + 2} Z`,
    fold: `M63 ${head} Q62 ${head - 7} 72 ${head - 3} L70 ${head + 8} Z`,
    drop: `M64 ${head} Q55 ${head - 2} 60 ${head + 14} Q67 ${head + 18} 69 ${head + 3} Z`,
    long: `M65 ${head} Q54 ${head - 3} 57 ${head + 22} Q69 ${head + 25} 70 ${head + 3} Z`,
    round: `M64 ${head} C51 ${head - 12} 50 ${head + 18} 64 ${head + 17} Q73 ${head + 9} 64 ${head} Z`,
    butterfly: `M66 ${head + 5} Q48 ${head - 16} 56 ${head - 10} Q71 ${head - 12} 73 ${head + 7} Z`,
  };
  const tailPaths = {
    curl: `M${back + 3} ${top + 5} C${back - 19} ${top - 13} ${back + 15} ${top - 20} ${back + 8} ${top - 5} C${back + 5} ${top + 1} ${back - 2} ${top - 6} ${back + 2} ${top - 9}`,
    up: `M${back + 2} ${top + 7} Q${back - 7} ${top - 1} ${back - 6} ${top - 13}`,
    low: `M${back + 2} ${top + 6} Q${back - 10} ${top + 13} ${back - 8} ${belly + 9}`,
    short: `M${back + 3} ${top + 5} L${back - 4} ${top + 1}`,
  };

  return (
    <Svg width={width} height={height} viewBox="-4 -16 104 80" accessible={false} pointerEvents="none">
      <Path d={tailPaths[tail]} fill="none" stroke={color} strokeWidth={ruff ? 9 : tail === 'curl' ? 6 : lean ? 2.5 : 4} strokeLinecap="round" />
      {feather && tail === 'low' ? <Path fill={color} d={`M${back + 2} ${top + 4} Q${back - 14} ${top + 12} ${back - 8} ${belly + 12} L${back - 3} ${belly + 3} L${back - 5} ${belly + 3} Q${back - 4} ${top + 15} ${back + 5} ${top + 10} Z`} /> : null}
      <Path fill={color} opacity={0.72} d={`M${back + 13} ${belly - 4} L${back + 21} 56 L${back + 25} 59 L${back + 18} 59 L${back + 6} ${belly} Z M54 ${belly - 2} L57 55 L62 59 L54 59 L49 ${belly - 2} Z`} />
      <Path fill={color} d={`M${back} ${top + 8} Q${back - 2} ${top} ${back + 10} ${top}
        Q42 ${top - (lean ? 7 : 0)} 57 ${top} Q62 ${top} 63 ${head + 5} Q62 ${head - (heavy ? 9 : 5)} 73 ${head - 3}
        L${77 + muzzle} ${head + 4} L${77 + muzzle} ${head + 10} L74 ${head + 12}
        Q${heavy ? 78 : 72} ${head + 18} 69 ${belly} L70 57 L75 59 L${70 - legWidth} 59 L60 ${belly}
        Q47 ${belly - (lean ? 16 : legs > 24 ? 10 : 2)} ${back + 15} ${belly}
        L${back + 10} 54 L${back + 15} 59 L${back + 5} 59 L${back + 3} ${belly + 4}
        Q${back - 5} ${belly - 1} ${back} ${top + 8} Z`} />
      <Path d={earPaths[ears]} fill={color} />
      {ruff ? <Path fill={color} d={`M61 ${head + 5} L54 ${head + 8} L57 ${head + 10} L50 ${top + 12} L54 ${top + 14} L52 ${belly + 3} L61 ${belly - 1} L65 ${belly + 5} L72 ${head + 12} Z`} /> : null}
      {beard ? <Path fill={color} d={`M70 ${head + 8} L${77 + muzzle} ${head + 8} L${76 + muzzle} ${head + 21} L${72 + muzzle} ${head + 18} L73 ${head + 23} L69 ${head + 14} Z`} /> : null}
      {shaggy ? <Path fill={color} d={`M${back} ${top + 10} L${back - 2} 53 L${back + 3} 50 L${back + 7} 55 L${back + 12} 51 L${back + 17} 56 L${back + 22} 52 L49 55 L53 51 L58 55 L63 51 L69 54 L68 ${top + 10} Z`} /> : null}
      {poodle ? <>
        <Circle cx={66} cy={head - 2} r={9} fill={color} />
        <Circle cx={back - 6} cy={top - 13} r={6} fill={color} />
        <Circle cx={66} cy={51} r={6} fill={color} />
        <Circle cx={back + 8} cy={51} r={6} fill={color} />
      </> : null}
    </Svg>
  );
});
