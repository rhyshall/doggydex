/* global __dirname */
// Validate the live Firestore breeds and coats catalog without modifying data.
// Usage: node scripts/validate-firestore-catalog.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

const serviceAccount = require(path.resolve(
  __dirname,
  '../temp/doggydex-f83a1-firebase-adminsdk-fbsvc-3e08ebc3fc.json',
));

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();
const outputPath = path.resolve(__dirname, '../reports/firestore-catalog-validation.json');
const allowedProgressRanks = new Set(require('../data/breed-unlock-levels.json'));

const breedRequirements = {
  breed_id: 'string',
  breed_name: 'string',
  size_category: 'string',
  weight_min_lbs: 'number',
  weight_max_lbs: 'number',
  height_min_inches: 'number',
  height_max_inches: 'number',
  energy_level: 'string',
  trainability: 'number',
  fun_fact: 'string',
  historical_purpose: 'string',
  origin_country: 'string',
  popularity_rank: 'number',
  progress_rank: 'number',
  coat_count: 'number',
  category_tags: 'array',
  thumbnail: 'string',
};

const coatRequirements = {
  coat_id: 'number',
  coat_name: 'string',
  breed_id: 'string',
  color_name: 'string',
  image_exists: 'boolean',
  image_two_exists: 'boolean',
  image_three_exists: 'boolean',
  img_filename: 'string',
  img_two_filename: 'string',
  img_three_filename: 'string',
};

function actualType(value) {
  if (Array.isArray(value)) return 'array';
  if (value instanceof Timestamp) return 'timestamp';
  if (value === null) return 'null';
  return typeof value;
}

function validateRequirements(collection, docId, data, requirements, issues) {
  Object.entries(requirements).forEach(([field, expectedType]) => {
    if (!Object.prototype.hasOwnProperty.call(data, field) || data[field] == null) {
      issues.push({ collection, document_id: docId, code: 'missing_required_field', field });
      return;
    }
    const foundType = actualType(data[field]);
    if (foundType !== expectedType) {
      issues.push({
        collection,
        document_id: docId,
        code: 'incorrect_field_type',
        field,
        expected: expectedType,
        actual: foundType,
      });
      return;
    }
    if (expectedType === 'string' && !data[field].trim()) {
      issues.push({ collection, document_id: docId, code: 'blank_required_field', field });
    }
    if (expectedType === 'array' && data[field].length === 0) {
      issues.push({ collection, document_id: docId, code: 'empty_required_array', field });
    }
  });
}

function findDuplicateNumericIds(documents, field) {
  const owners = new Map();
  documents.forEach(({ id, data }) => {
    const value = data[field];
    if (!Number.isFinite(value)) return;
    if (!owners.has(value)) owners.set(value, []);
    owners.get(value).push(id);
  });
  return [...owners.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([value, document_ids]) => ({ field, value, document_ids }));
}

async function validateCatalog() {
  const [breedSnapshot, coatSnapshot] = await Promise.all([
    db.collection('breeds').get(),
    db.collection('coats').get(),
  ]);
  const breeds = breedSnapshot.docs.map((doc) => ({ id: doc.id, data: doc.data() }));
  const coats = coatSnapshot.docs.map((doc) => ({ id: doc.id, data: doc.data() }));
  const breedIds = new Set(breeds.map(({ id }) => id));
  const actualCoatCounts = new Map();
  const issues = [];

  breeds.forEach(({ id, data }) => {
    validateRequirements('breeds', id, data, breedRequirements, issues);
    if (data.breed_id !== id) {
      issues.push({ collection: 'breeds', document_id: id, code: 'document_id_mismatch', field: 'breed_id', value: data.breed_id });
    }
    if (Number.isFinite(data.weight_min_lbs) && Number.isFinite(data.weight_max_lbs) && data.weight_min_lbs > data.weight_max_lbs) {
      issues.push({ collection: 'breeds', document_id: id, code: 'invalid_weight_range' });
    }
    if (Number.isFinite(data.height_min_inches) && Number.isFinite(data.height_max_inches) && data.height_min_inches > data.height_max_inches) {
      issues.push({ collection: 'breeds', document_id: id, code: 'invalid_height_range' });
    }
    if (Number.isFinite(data.trainability) && (data.trainability < 1 || data.trainability > 5)) {
      issues.push({ collection: 'breeds', document_id: id, code: 'invalid_trainability', value: data.trainability });
    }
    if (Number.isFinite(data.progress_rank) && !allowedProgressRanks.has(data.progress_rank)) {
      issues.push({ collection: 'breeds', document_id: id, code: 'nonstandard_progress_rank', value: data.progress_rank });
    }
    if (Number.isFinite(data.coat_count) && (!Number.isInteger(data.coat_count) || data.coat_count < 0)) {
      issues.push({ collection: 'breeds', document_id: id, code: 'invalid_coat_count', value: data.coat_count });
    }
  });

  coats.forEach(({ id, data }) => {
    validateRequirements('coats', id, data, coatRequirements, issues);
    if (data.coat_name !== id) {
      issues.push({ collection: 'coats', document_id: id, code: 'document_id_mismatch', field: 'coat_name', value: data.coat_name });
    }
    if (typeof data.breed_id === 'string') {
      actualCoatCounts.set(data.breed_id, (actualCoatCounts.get(data.breed_id) || 0) + 1);
      if (!breedIds.has(data.breed_id)) {
        issues.push({ collection: 'coats', document_id: id, code: 'missing_breed_reference', value: data.breed_id });
      }
      if (!id.startsWith(`${data.breed_id}__`)) {
        issues.push({ collection: 'coats', document_id: id, code: 'coat_namespace_mismatch', value: data.breed_id });
      }
    }
    if (Number.isFinite(data.coat_id) && (!Number.isInteger(data.coat_id) || data.coat_id < 1)) {
      issues.push({ collection: 'coats', document_id: id, code: 'invalid_coat_id', value: data.coat_id });
    }
  });

  breeds.forEach(({ id, data }) => {
    const actual = actualCoatCounts.get(id) || 0;
    if (data.coat_count !== actual) {
      issues.push({
        collection: 'breeds',
        document_id: id,
        code: 'coat_count_mismatch',
        declared: data.coat_count,
        actual,
      });
    }
  });

  const duplicates = [
    ...findDuplicateNumericIds(breeds, 'id'),
    ...findDuplicateNumericIds(coats, 'coat_id'),
  ];
  duplicates.forEach((duplicate) => issues.push({ collection: 'catalog', code: 'duplicate_numeric_id', ...duplicate }));

  const issuesByCode = issues.reduce((counts, issue) => {
    counts[issue.code] = (counts[issue.code] || 0) + 1;
    return counts;
  }, {});
  const report = {
    generated_at: new Date().toISOString(),
    valid: issues.length === 0,
    totals: { breeds: breeds.length, coats: coats.length, issues: issues.length },
    issues_by_code: issuesByCode,
    issues,
  };

  fs.writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({ output_path: outputPath, ...report }, null, 2));
  if (issues.length) process.exitCode = 2;
}

validateCatalog().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
