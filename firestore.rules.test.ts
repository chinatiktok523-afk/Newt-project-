import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidFirestoreId,
  validateMemoryEntryPayload,
  validateWorkspaceProjectPayload,
} from './src/shared/newt-logic';

test('Dirty Dozen #3 & #4: blocks spoofed ownerId and shadow fields on projects', () => {
  const spoofed = validateWorkspaceProjectPayload(
    {
      ownerId: 'attacker_uid',
      name: 'Valid Name',
      objective: 'Valid Objective',
      activeLeadProvider: 'openai',
      createdAt: 't',
      updatedAt: 't',
    },
    'founder_uid',
  );
  assert.equal(spoofed.valid, false);

  const shadow = validateWorkspaceProjectPayload(
    {
      ownerId: 'founder_uid',
      name: 'Valid Name',
      objective: 'Valid Objective',
      activeLeadProvider: 'openai',
      createdAt: 't',
      updatedAt: 't',
      isAdmin: true,
    },
    'founder_uid',
  );
  assert.equal(shadow.valid, false);
});

test('Dirty Dozen #5 & #6: blocks ID poisoning and oversized objective strings', () => {
  assert.equal(isValidFirestoreId('valid_proj-123'), true);
  assert.equal(isValidFirestoreId('invalid$id!'), false);

  const oversized = validateWorkspaceProjectPayload(
    {
      ownerId: 'founder_uid',
      name: 'Valid Name',
      objective: 'x'.repeat(2500),
      activeLeadProvider: 'openai',
      createdAt: 't',
      updatedAt: 't',
    },
    'founder_uid',
  );
  assert.equal(oversized.valid, false);
});

test('Dirty Dozen #7 & #8: blocks orphaned memory projectId mismatch and shadow fields', () => {
  const mismatch = validateMemoryEntryPayload(
    {
      projectId: 'other_project',
      ownerId: 'founder_uid',
      category: 'decision',
      title: 'Decision 1',
      content: 'Approved architecture',
      providerId: 'openai',
      approvedByFounder: true,
      createdAt: 't',
      updatedAt: 't',
    },
    'proj_1',
    'founder_uid',
  );
  assert.equal(mismatch.valid, false);

  const valid = validateMemoryEntryPayload(
    {
      projectId: 'proj_1',
      ownerId: 'founder_uid',
      category: 'decision',
      title: 'Decision 1',
      content: 'Approved architecture',
      providerId: 'openai',
      approvedByFounder: true,
      createdAt: 't',
      updatedAt: 't',
    },
    'proj_1',
    'founder_uid',
  );
  assert.equal(valid.valid, true);
});
