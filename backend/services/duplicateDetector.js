const { pipeline } = require('@xenova/transformers');

const MODEL_NAME = 'Xenova/all-MiniLM-L6-v2';
const SIMILARITY_THRESHOLD = 0.80;

let extractorPromise = null;

/**
 * Lazily initialize and cache the Xenova feature-extraction pipeline.
 * Resets the cached promise if initialization fails so subsequent calls can retry.
 * @returns {Promise<Function>}
 */
const getExtractor = () => {
  if (!extractorPromise) {
    extractorPromise = pipeline('feature-extraction', MODEL_NAME).catch((err) => {
      extractorPromise = null;
      throw err;
    });
  }
  return extractorPromise;
};

/**
 * Generate a 384-dimensional L2-normalized embedding vector for a text string.
 * @param {string} text
 * @returns {Promise<number[]>}
 */
const getEmbedding = async (text) => {
  const normalizedText = typeof text === 'string' ? text.trim() : '';
  if (!normalizedText) {
    throw new Error('Cannot generate embedding for empty text');
  }

  const extractor = await getExtractor();
  const output = await extractor(normalizedText, {
    pooling: 'mean',
    normalize: true,
  });

  return Array.from(output.data);
};

/**
 * Compute cosine similarity between two numeric vectors.
 * @param {number[]} vecA
 * @param {number[]} vecB
 * @returns {number}
 */
const cosineSimilarity = (vecA, vecB) => {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i += 1) {
    const a = vecA[i];
    const b = vecB[i];
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  if (denominator === 0) {
    return 0;
  }

  return dotProduct / denominator;
};

/**
 * Compare a candidate embedding against all existing issues in a project.
 * @param {string|import('mongoose').Types.ObjectId} projectId
 * @param {number[]} newEmbedding
 * @param {import('mongoose').Model} IssueModel
 * @returns {Promise<{ isDuplicate: boolean, matchedIssue?: object, score?: number }>}
 */
const findDuplicate = async (projectId, newEmbedding, IssueModel) => {
  if (!projectId || !Array.isArray(newEmbedding) || newEmbedding.length === 0) {
    return { isDuplicate: false };
  }

  const existingIssues = await IssueModel.find({
    projectId,
    'embedding.0': { $exists: true },
  }).select('title description status severity source embedding createdAt');

  let bestMatch = null;
  let bestScore = -1;

  for (const issue of existingIssues) {
    const score = cosineSimilarity(newEmbedding, issue.embedding);
    if (score > bestScore) {
      bestScore = score;
      bestMatch = issue;
    }
  }

  if (bestMatch && bestScore > SIMILARITY_THRESHOLD) {
    const matchedIssue = bestMatch.toObject();
    delete matchedIssue.embedding;

    return {
      isDuplicate: true,
      matchedIssue,
      score: Number(bestScore.toFixed(4)),
    };
  }

  return { isDuplicate: false };
};

module.exports = {
  getEmbedding,
  findDuplicate,
  cosineSimilarity,
  SIMILARITY_THRESHOLD,
};
