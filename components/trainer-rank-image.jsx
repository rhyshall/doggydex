import { Image } from 'expo-image';

export const RANK_IMAGES = {
  "Puppy Trainee": require('../assets/images/trainer-ranks/puppy-trainee.png'),
  "Treat Pouch Apprentice": require('../assets/images/trainer-ranks/treat-pouch-apprentice.png'),
  "Certified Belly-Rub Technician": require('../assets/images/trainer-ranks/belly-rub-technician.png'),
  "Dog Walker": require('../assets/images/trainer-ranks/dog-walker.png'),
  "Kennel Assistant": require('../assets/images/trainer-ranks/kennel-assistant.png'),
  "Unlicensed Barkitect": require('../assets/images/trainer-ranks/unlicensed-barkitect.png'),
  "Chief Treat Officer": require('../assets/images/trainer-ranks/chief-treat-officer.png'),
  "Director of Barketing": require('../assets/images/trainer-ranks/director-of-barketing.png'),
  "Dog Trainer": require('../assets/images/trainer-ranks/dog-trainer.png'),
  "Dog Detective": require('../assets/images/trainer-ranks/dog-detective.png'),
  "Supreme Dog Park Supervisor": require('../assets/images/trainer-ranks/supreme-dog-park-supervisor.png'),
  "Senior Snoopervisor": require('../assets/images/trainer-ranks/senior-snoopervisor.png'),
  "Furensic Mastermind": require('../assets/images/trainer-ranks/furensic-mastermind.png'),
  "Sherlock Bones": require('../assets/images/trainer-ranks/sherlock-bones.png'),
  "Canine Connoisseur": require('../assets/images/trainer-ranks/canine-connoisseur.png'),
  "Canine Virtuoso": require('../assets/images/trainer-ranks/canine-virtuoso.png'),
  "Canine Elite": require('../assets/images/trainer-ranks/canine-elite.png'),
  "The Furminator": require('../assets/images/trainer-ranks/the-furminator.png'),
  "Alpha of the Pack": require('../assets/images/trainer-ranks/alpha-of-the-pack.png'),
  "Top Dog": require('../assets/images/trainer-ranks/top-dog.png'),
  "The Bark Knight": require('../assets/images/trainer-ranks/the-bark-knight.png'),
  "DoggyDex Champion": require('../assets/images/trainer-ranks/doggydex-champion.png'),
  "DoggyDex Legend": require('../assets/images/trainer-ranks/doggydex-legend.png'),
  "DoggyDex Wizard": require('../assets/images/trainer-ranks/doggydex-wizard.png'),
  "DoggyDex Grandmaster": require('../assets/images/trainer-ranks/doggydex-grandmaster.png'),
  "DoggyDex Mythic": require('../assets/images/trainer-ranks/doggydex-mythic.png'),
  "DoggyDex Immortal": require('../assets/images/trainer-ranks/doggydex-immortal.png'),
  "DoggyDex Eternal": require('../assets/images/trainer-ranks/doggydex-eternal.png'),
};

// Rank names come from the existing XP progression calculation on every screen.
export function TrainerRankImage({ rank, size = 56 }) {
  const source = RANK_IMAGES[rank];
  if (!source) return null;
  return <Image source={source} accessibilityLabel={`${rank} rank badge`}
    style={{ width: size, height: size, flexShrink: 0 }} contentFit="contain" transition={0} />;
}
