import { Image } from 'expo-image';

const RANK_IMAGES = {
  "Puppy Trainee": require('../assets/images/trainer-ranks/puppy-trainee.png'),
  "Treat Pouch Apprentice": require('../assets/images/trainer-ranks/treat-pouch-apprentice.png'),
  "Certified Belly-Rub Technician": require('../assets/images/trainer-ranks/belly-rub-technician.png'),
  "Dog Walker": require('../assets/images/trainer-ranks/dog-walker.png'),
  "Kennel Assistant": require('../assets/images/trainer-ranks/kennel-assistant.png'),
  "Dog Trainer": require('../assets/images/trainer-ranks/dog-trainer.png'),
  "Dog Detective": require('../assets/images/trainer-ranks/dog-detective.png'),
  "Senior Snoopervisor": require('../assets/images/trainer-ranks/senior-snoopervisor.png'),
  "Canine Connoisseur": require('../assets/images/trainer-ranks/canine-connoisseur.png'),
  "Breed Expert": require('../assets/images/trainer-ranks/breed-expert.png'),
  "Master Breed Spotter": require('../assets/images/trainer-ranks/master-breed-spotter.png'),
  "Top Dog": require('../assets/images/trainer-ranks/top-dog.png'),
  "DoggyDex Champion": require('../assets/images/trainer-ranks/doggydex-champion.png'),
  "DoggyDex Legend": require('../assets/images/trainer-ranks/doggydex-legend.png'),
};

// Rank names come from the existing XP progression calculation on every screen.
export function TrainerRankImage({ rank, size = 56 }) {
  const source = RANK_IMAGES[rank];
  if (!source) return null;
  return <Image source={source} accessibilityLabel={`${rank} rank badge`}
    style={{ width: size, height: size, flexShrink: 0 }} contentFit="contain" transition={0} />;
}
