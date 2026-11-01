# Historical-purpose copy update

`breed-historical-purposes.json` contains the reviewed migration copy for all 135
existing Firestore breed documents. It is not a UI override or progression dataset.
Descriptions expand the existing roles into short, plain-language explanations.

Run `node scripts/update-breed-historical-purposes.cjs` to preview, then add
`--write` to apply. The script checks exact catalog coverage, backs up the previous
text, applies one atomic batch with document update-time preconditions, and reads
back every document to verify that only `historical_purpose` changed.

Historical references used to check terminology and clarify ambiguous entries:

- [AKC breed groups and working roles](https://www.akc.org/expert-advice/dog-breeds/history-akc-breed-groups/)
- [Toy breeds and companionship](https://www.akc.org/expert-advice/lifestyle/toy-group-dogs/)
- [Bull Terrier history](https://www.akc.org/expert-advice/dog-breeds/bull-terrier-history/)
- [Bulldog history](https://www.akc.org/expert-advice/dog-breeds/bulldog-history/)
- [American Staffordshire Terrier history](https://www.akc.org/expert-advice/dog-breeds/american-staffordshire-terrier-history-amstaff/)
- [Bully breed histories](https://www.akc.org/expert-advice/dog-breeds/meet-bully-breeds/)
- [Kooikerhondje history](https://www.akc.org/expert-advice/dog-breeds/behind-the-breed-kooiker-history/)
- [Nova Scotia Duck Tolling Retriever history](https://www.akc.org/expert-advice/dog-breeds/nova-scotia-duck-tolling-retriever-history/)
- [Rhodesian Ridgeback hunting role](https://www.akc.org/expert-advice/dog-breeds/the-rhodesian-ridgeback-once-hunted-lions/)
- [Brussels Griffon history](https://www.akc.org/expert-advice/dog-breeds/brussels-griffon-history/)
- [Canadian Eskimo Dog working roles](https://www.ckc.ca/en/Choosing-a-Dog/Choosing-a-Breed/Working-Dogs/Canadian-Eskimo-Dog)
- [Dogue de Bordeaux working roles](https://www.akc.org/press-releases/akc-welcomes-dogue-de-bordeaux-to-working-group/)
- [Finnish Spitz](https://www.akc.org/dog-breeds/finnish-spitz/)
- [Portuguese Water Dog history](https://www.akc.org/expert-advice/dog-breeds/portuguese-water-dog-history/)
- [Poodle history](https://www.akc.org/expert-advice/dog-breeds/poodle-history/)
- [Labrador Retriever history](https://www.akc.org/expert-advice/dog-breeds/labrador-retriever-history/)
- [Norwegian Elkhound history](https://www.akc.org/expert-advice/dog-breeds/norwegian-elkhound-history/)
- [American Water Spaniel roles](https://www.akc.org/expert-advice/lifestyle/7-things-you-didnt-know-about-the-american-water-spaniel/)
- [Sealyham Terrier history](https://www.sealyham.org/content.aspx?club_id=189012&module_id=747133&page_id=22)
- [Samoyed history](https://www.akc.org/expert-advice/dog-breeds/samoyed-history/)

This update does not modify fun facts, coat data, or progression fields.
