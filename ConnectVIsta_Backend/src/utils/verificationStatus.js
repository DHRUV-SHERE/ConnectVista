/**
 * Verification helpers. A provider may have uploaded the same document type more than once
 * (legacy data); only the most recent upload of each type counts.
 */
const latestPerType = (documents = []) => {
  const latest = new Map();
  documents.forEach((d, index) => {
    const at = d.uploadedAt ? new Date(d.uploadedAt).getTime() : 0;
    const prev = latest.get(d.documentType);
    if (!prev || at > prev.at || (at === prev.at && index > prev.index)) latest.set(d.documentType, { doc: d, at, index });
  });
  return Array.from(latest.values()).map((x) => x.doc);
};

/**
 * Overall decision from the latest document of every type:
 *   any rejected -> 'rejected'; all approved -> 'approved'; otherwise 'pending'.
 */
const overallFromDocuments = (documents = []) => {
  const statuses = latestPerType(documents).map((d) => d.status);
  if (statuses.includes('rejected')) return 'rejected';
  if (statuses.length && statuses.every((s) => s === 'approved')) return 'approved';
  return 'pending';
};

module.exports = { latestPerType, overallFromDocuments };
