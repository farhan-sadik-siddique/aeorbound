import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Lock,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import {
  MANUAL_PLAINTEXT_NULL_NOTE,
  MIN_PASSPHRASE_LENGTH,
  activeKeySession,
  applyLetterMigrationUpdates,
  applyVaultItemMigrationUpdates,
  computeSafetyNumber,
  createEncryptedUserKeyRecord,
  detectPartnerKeyChange,
  encryptExistingSentLetters,
  encryptExistingVaultItems,
  evaluatePassphraseStrength,
  fetchOwnUserKeyState,
  fetchPartnerPublicKey,
  generateRecoveryPhrase,
  importUnlockedKeyMaterial,
  parseRecoveryPhrase,
  pickConfirmationIndices,
  readStoredPartnerSafetyNumber,
  recordRecoveryDrillPassed,
  runRecoveryDrill,
  saveOwnUserKeyRecord,
  saveStoredPartnerSafetyNumber,
  unwrapBundleWithPassphrase,
  unwrapBundleWithRecovery,
  updatePassphraseWrap,
  wrapBundleWithPassphrase,
  type GeneratedRecoveryPhrase,
  type PartnerPublicKeyInfo,
  type RecoveryDrillStep,
  type StoredUserKeyState,
} from '../../lib/crypto';
import { supabase } from '../../lib/supabase';
import { Button, Card } from '../../ui';

interface SecurityPanelProps {
  coupleId: string;
  userId: string;
  partnerId: string | null;
  partnerName: string;
  onSessionChanged: (unlocked: boolean) => void;
  onMigrationComplete: () => Promise<void>;
}

export function SecurityPanel({
  coupleId,
  userId,
  partnerId,
  partnerName,
  onSessionChanged,
  onMigrationComplete,
}: SecurityPanelProps) {
  const [loading, setLoading] = useState(true);
  const [keyState, setKeyState] = useState<StoredUserKeyState | null>(null);
  const [partnerKey, setPartnerKey] = useState<PartnerPublicKeyInfo | null>(null);
  const [partnerSafety, setPartnerSafety] = useState<string | null>(null);
  const [storedSafety, setStoredSafety] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(() => activeKeySession.isUnlocked());
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Onboarding state
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [pendingRecovery, setPendingRecovery] = useState<GeneratedRecoveryPhrase | null>(null);
  const [confirmIndices, setConfirmIndices] = useState<[number, number, number] | null>(null);
  const [confirmWords, setConfirmWords] = useState<string[]>(['', '', '']);
  const [copiedPhrase, setCopiedPhrase] = useState(false);

  // Unlock state
  const [unlockMode, setUnlockMode] = useState<'passphrase' | 'recovery'>('passphrase');
  const [unlockInput, setUnlockInput] = useState('');

  // Change passphrase state
  const [showChangePass, setShowChangePass] = useState(false);
  const [currentPassForChange, setCurrentPassForChange] = useState('');
  const [newPassForChange, setNewPassForChange] = useState('');

  // Recovery drill state
  const [drillPass, setDrillPass] = useState('');
  const [drillPhrase, setDrillPhrase] = useState('');
  const [drillSteps, setDrillSteps] = useState<RecoveryDrillStep[]>([]);

  // Migration state
  const [migrationSummary, setMigrationSummary] = useState<string | null>(null);

  useEffect(() => {
    void refreshState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupleId, userId, partnerId]);

  async function refreshState() {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [own, partner] = await Promise.all([
        fetchOwnUserKeyState(userId),
        partnerId ? fetchPartnerPublicKey() : Promise.resolve(null),
      ]);
      setKeyState(own);
      setPartnerKey(partner);
      if (partner && partnerId) {
        const fp = await computeSafetyNumber(partner.public_key);
        setPartnerSafety(fp);
        setStoredSafety(readStoredPartnerSafetyNumber(coupleId, partnerId));
      } else {
        setPartnerSafety(null);
        setStoredSafety(null);
      }
      setUnlocked(activeKeySession.isUnlocked());
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not load encryption settings.'
      );
    } finally {
      setLoading(false);
    }
  }

  function handleStartOnboarding(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    const strength = evaluatePassphraseStrength(passphrase);
    if (!strength.valid) {
      setErrorMessage(strength.hint);
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setErrorMessage('Passphrases do not match.');
      return;
    }
    void (async () => {
      try {
        const generated = await generateRecoveryPhrase();
        setPendingRecovery(generated);
        setConfirmIndices(pickConfirmationIndices());
        setConfirmWords(['', '', '']);
        setCopiedPhrase(false);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Could not generate recovery phrase.');
      }
    })();
  }

  async function handleFinishOnboarding(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingRecovery || !confirmIndices) return;
    setErrorMessage(null);
    for (let i = 0; i < 3; i += 1) {
      const expected = pendingRecovery.words[confirmIndices[i]];
      if (confirmWords[i].trim().toLowerCase() !== expected) {
        setErrorMessage(`Word ${confirmIndices[i] + 1} did not match your recovery phrase.`);
        return;
      }
    }
    setBusy(true);
    try {
      const { record, unlocked: material } = await createEncryptedUserKeyRecord(
        userId,
        passphrase,
        pendingRecovery.entropy
      );
      const saved = await saveOwnUserKeyRecord(userId, coupleId, record);
      activeKeySession.unlock(material);
      setKeyState(saved);
      setUnlocked(true);
      onSessionChanged(true);
      setPendingRecovery(null);
      setConfirmIndices(null);
      setPassphrase('');
      setConfirmPassphrase('');
      setConfirmWords(['', '', '']);
      setStatusMessage('Encryption keys created and unlocked on this device.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not save encryption keys.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!keyState || !unlockInput.trim()) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const bundle =
        unlockMode === 'passphrase'
          ? await unwrapBundleWithPassphrase(
              keyState.record.wrapped_priv_passphrase,
              unlockInput,
              userId
            )
          : await unwrapBundleWithRecovery(
              keyState.record.wrapped_priv_recovery,
              await parseRecoveryPhrase(unlockInput),
              userId
            );
      const material = await importUnlockedKeyMaterial(bundle);
      activeKeySession.unlock(material);
      setUnlocked(true);
      onSessionChanged(true);
      setUnlockInput('');
      setStatusMessage('Unlocked for this session.');
    } catch {
      setErrorMessage(
        unlockMode === 'passphrase'
          ? 'Passphrase did not unlock your keys.'
          : 'Recovery phrase did not unlock your keys.'
      );
    } finally {
      setBusy(false);
    }
  }

  function handleLock() {
    activeKeySession.lock();
    setUnlocked(false);
    onSessionChanged(false);
    setStatusMessage('Keys locked and cleared from memory.');
  }

  async function handleChangePassphrase(e: React.FormEvent) {
    e.preventDefault();
    if (!keyState) return;
    setErrorMessage(null);
    setStatusMessage(null);
    const strength = evaluatePassphraseStrength(newPassForChange);
    if (!strength.valid) {
      setErrorMessage(strength.hint);
      return;
    }
    setBusy(true);
    try {
      // Re-wrap the existing unified bundle only; public key and ciphertext remain unchanged.
      const bundle = await unwrapBundleWithPassphrase(
        keyState.record.wrapped_priv_passphrase,
        currentPassForChange,
        userId
      );
      const newWrap = await wrapBundleWithPassphrase(bundle, newPassForChange, userId);
      const updated = await updatePassphraseWrap(userId, newWrap, {
        ...keyState.record.kdf_params,
        salt: newWrap.salt,
        iterations: newWrap.iterations ?? keyState.record.kdf_params.iterations,
      });
      setKeyState(updated);
      setCurrentPassForChange('');
      setNewPassForChange('');
      setShowChangePass(false);
      setStatusMessage('Passphrase updated. Existing encrypted items were not re-encrypted.');
    } catch {
      setErrorMessage('Current passphrase did not unlock your keys.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRunDrill(e: React.FormEvent) {
    e.preventDefault();
    if (!keyState) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await runRecoveryDrill({
        userId,
        record: keyState.record,
        passphrase: drillPass,
        recoveryPhrase: drillPhrase,
      });
      const updated = await recordRecoveryDrillPassed(userId, result.passedAtIso);
      setKeyState(updated);
      setDrillSteps(result.steps);
      setDrillPass('');
      setDrillPhrase('');
      setStatusMessage('Recovery drill passed. Migration is now unlocked.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Recovery drill failed. Check both secrets.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleMigrateExisting() {
    if (!keyState || !keyState.recovery_drill_passed_at) return;
    const keys = activeKeySession.getKeys();
    if (!keys) {
      setErrorMessage('Unlock your keys before encrypting existing items.');
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    setMigrationSummary(null);
    try {
      const vaultRes = await supabase
        .from('vault_items')
        .select('id, owner_id, title, link, budget, occasion, notes, encrypted')
        .eq('owner_id', userId);
      if (vaultRes.error) {
        throw new Error(vaultRes.error.message);
      }
      const vaultUpdates = await encryptExistingVaultItems(
        vaultRes.data ?? [],
        keys.vaultKey,
        userId
      );
      const vaultCount = await applyVaultItemMigrationUpdates(vaultUpdates, userId);

      let letterCount = 0;
      let letterNote = '';
      if (partnerId && partnerKey) {
        const letterRes = await supabase
          .from('sealed_letters')
          .select('id, sender_id, title, body, unlock_date, encrypted')
          .eq('couple_id', coupleId)
          .eq('sender_id', userId);
        if (letterRes.error) {
          throw new Error(letterRes.error.message);
        }
        const letterUpdates = await encryptExistingSentLetters(letterRes.data ?? [], {
          senderId: userId,
          recipientId: partnerId,
          senderPublicJwk: keys.identityPublicJwk,
          senderPrivateKey: keys.identityPrivateKey,
          recipientPublicJwk: partnerKey.public_key,
        });
        letterCount = await applyLetterMigrationUpdates(letterUpdates, userId);
      } else {
        letterNote = ` Sent letters wait until ${partnerName} sets up encryption keys.`;
      }

      await onMigrationComplete();
      setMigrationSummary(
        `Verified and stored ciphertext for ${vaultCount} Private Drawer item(s) and ${letterCount} sent letter(s).${letterNote} ${MANUAL_PLAINTEXT_NULL_NOTE}`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Migration failed before finishing.'
      );
    } finally {
      setBusy(false);
    }
  }

  function handleVerifyPartnerSafety() {
    if (!partnerId || !partnerSafety) return;
    saveStoredPartnerSafetyNumber(coupleId, partnerId, partnerSafety);
    setStoredSafety(partnerSafety);
    setStatusMessage(`Safety number for ${partnerName} saved on this device.`);
  }

  const strength = evaluatePassphraseStrength(passphrase);
  const keyChange =
    partnerSafety !== null ? detectPartnerKeyChange(storedSafety, partnerSafety) : null;

  return (
    <Card className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-accent flex items-center gap-1.5">
          <KeyRound className="w-3.5 h-3.5" /> Protect your private items
        </p>
        {keyState && (
          <span className="text-xs text-muted flex items-center gap-1">
            {unlocked ? (
              <>
                <Unlock className="w-3.5 h-3.5 text-accent" /> Unlocked
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" /> Locked
              </>
            )}
          </span>
        )}
      </div>

      {loading ? (
        <p className="text-xs text-muted">Checking encryption key status...</p>
      ) : !keyState ? (
        pendingRecovery && confirmIndices ? (
          <form onSubmit={handleFinishOnboarding} className="space-y-3">
            <p className="text-xs text-fg">
              Write these 12 recovery words down in order. They are shown only once.
            </p>
            <ol className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 rounded-xl bg-page border border-line p-3 text-xs text-fg font-mono tabular-nums">
              {pendingRecovery.words.map((word, idx) => (
                <li key={`${idx}-${word}`} className="flex gap-1.5">
                  <span className="text-muted w-5 text-right">{idx + 1}.</span>
                  <span>{word}</span>
                </li>
              ))}
            </ol>
            <Button
              variant="secondary"
              className="w-full text-xs"
              onClick={() => {
                void navigator.clipboard?.writeText(pendingRecovery.phrase).then(() => {
                  setCopiedPhrase(true);
                  window.setTimeout(() => setCopiedPhrase(false), 1800);
                });
              }}
            >
              {copiedPhrase ? (
                <>
                  <Check className="w-3.5 h-3.5 text-accent" /> Copied phrase
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy recovery phrase
                </>
              )}
            </Button>
            <div className="space-y-2 pt-1">
              <p className="text-xs text-muted">
                Confirm three words from the list above to finish setup.
              </p>
              <div className="grid grid-cols-3 gap-2">
                {confirmIndices.map((wordIdx, pos) => (
                  <label key={wordIdx} className="space-y-1">
                    <span className="block text-[11px] text-muted">Word {wordIdx + 1}</span>
                    <input
                      type="text"
                      required
                      value={confirmWords[pos]}
                      onChange={(e) => {
                        const next = [...confirmWords];
                        next[pos] = e.target.value;
                        setConfirmWords(next);
                      }}
                      className="w-full min-h-[44px] rounded-xl bg-page border border-line px-2.5 py-2 text-base text-fg focus:border-accent"
                    />
                  </label>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                variant="ghost"
                onClick={() => {
                  setPendingRecovery(null);
                  setConfirmIndices(null);
                }}
              >
                Back
              </Button>
              <Button type="submit" variant="primary" disabled={busy} className="flex-1 text-xs">
                {busy ? 'Saving keys...' : 'Confirm and create keys'}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleStartOnboarding} className="space-y-3">
            <p className="text-xs text-muted">
              Set a separate passphrase to encrypt your Private Drawer and Letters on this device before upload.
            </p>
            <p className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2 flex gap-2 items-start">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                If you forget both your passphrase and your recovery phrase, no one can recover your encrypted items, including the app operator.
              </span>
            </p>
            <label className="block space-y-1">
              <span className="text-xs text-muted">
                Passphrase (at least {MIN_PASSPHRASE_LENGTH} characters)
              </span>
              <input
                type="password"
                required
                minLength={MIN_PASSPHRASE_LENGTH}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                autoComplete="new-password"
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              />
            </label>
            {passphrase.length > 0 && (
              <p className="text-xs text-muted">{strength.hint}</p>
            )}
            <label className="block space-y-1">
              <span className="text-xs text-muted">Confirm passphrase</span>
              <input
                type="password"
                required
                minLength={MIN_PASSPHRASE_LENGTH}
                value={confirmPassphrase}
                onChange={(e) => setConfirmPassphrase(e.target.value)}
                autoComplete="new-password"
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg focus:border-accent"
              />
            </label>
            <Button type="submit" variant="primary" className="w-full text-xs">
              Generate recovery phrase
            </Button>
          </form>
        )
      ) : (
        <div className="space-y-4">
          {!unlocked ? (
            <form onSubmit={handleUnlock} className="space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-page border border-line">
                <button
                  type="button"
                  onClick={() => {
                    setUnlockMode('passphrase');
                    setUnlockInput('');
                  }}
                  className={`min-h-[44px] rounded-lg text-xs font-medium cursor-pointer ${
                    unlockMode === 'passphrase' ? 'btn-primary' : 'text-muted hover:text-fg'
                  }`}
                >
                  Passphrase
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUnlockMode('recovery');
                    setUnlockInput('');
                  }}
                  className={`min-h-[44px] rounded-lg text-xs font-medium cursor-pointer ${
                    unlockMode === 'recovery' ? 'btn-primary' : 'text-muted hover:text-fg'
                  }`}
                >
                  Recovery phrase
                </button>
              </div>
              <input
                type={unlockMode === 'passphrase' ? 'password' : 'text'}
                required
                value={unlockInput}
                onChange={(e) => setUnlockInput(e.target.value)}
                placeholder={
                  unlockMode === 'passphrase'
                    ? 'Enter your passphrase'
                    : 'Enter 12 words separated by spaces'
                }
                aria-label={unlockMode === 'passphrase' ? 'Passphrase' : 'Recovery phrase'}
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
              <Button type="submit" variant="primary" disabled={busy} className="w-full text-xs">
                {busy ? 'Unlocking...' : 'Unlock keys'}
              </Button>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={handleLock} className="flex-1 text-xs">
                <Lock className="w-3.5 h-3.5" /> Lock now
              </Button>
              <Button
                variant="ghost"
                onClick={() => setShowChangePass((v) => !v)}
                className="flex-1 text-xs"
              >
                Change passphrase
              </Button>
            </div>
          )}

          {showChangePass && unlocked && (
            <form onSubmit={handleChangePassphrase} className="space-y-2.5 pt-2 border-t border-line">
              <p className="text-xs text-muted">
                Re-wraps your key bundle only. Encrypted items and your partner safety number stay unchanged.
              </p>
              <input
                type="password"
                required
                value={currentPassForChange}
                onChange={(e) => setCurrentPassForChange(e.target.value)}
                placeholder="Current passphrase"
                aria-label="Current passphrase"
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
              <input
                type="password"
                required
                minLength={MIN_PASSPHRASE_LENGTH}
                value={newPassForChange}
                onChange={(e) => setNewPassForChange(e.target.value)}
                placeholder={`New passphrase (${MIN_PASSPHRASE_LENGTH}+ chars)`}
                aria-label="New passphrase"
                className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
              />
              <Button type="submit" variant="primary" disabled={busy} className="w-full text-xs">
                {busy ? 'Updating...' : 'Save new passphrase'}
              </Button>
            </form>
          )}

          {/* Partner safety number */}
          {partnerId && (
            <div className="pt-3 border-t border-line space-y-2">
              <p className="text-xs text-accent flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" /> {partnerName} safety number
              </p>
              {!partnerSafety ? (
                <p className="text-xs text-muted">
                  {partnerName} has not set up encryption keys yet.
                </p>
              ) : (
                <>
                  {keyChange?.changed && (
                    <p
                      role="alert"
                      className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2 flex gap-2 items-start"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {partnerName}&apos;s encryption key changed on the server. Confirm the new safety number in person before sending new letters.
                      </span>
                    </p>
                  )}
                  <p className="font-mono text-sm text-fg bg-page border border-line rounded-xl px-3 py-2 tabular-nums tracking-wider">
                    {partnerSafety}
                  </p>
                  <Button
                    variant="secondary"
                    onClick={handleVerifyPartnerSafety}
                    className="w-full text-xs"
                  >
                    {storedSafety === partnerSafety ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-accent" /> Verified on this device
                      </>
                    ) : (
                      'Mark safety number verified'
                    )}
                  </Button>
                </>
              )}
            </div>
          )}

          {/* Recovery drill */}
          <div className="pt-3 border-t border-line space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-accent">Recovery drill</p>
              <span className="text-xs text-muted">
                {keyState.recovery_drill_passed_at ? 'Passed' : 'Required before migration'}
              </span>
            </div>
            {keyState.recovery_drill_passed_at ? (
              <p className="text-xs text-muted">
                Last passed {keyState.recovery_drill_passed_at.slice(0, 10)}.
              </p>
            ) : (
              <form onSubmit={handleRunDrill} className="space-y-2">
                <p className="text-xs text-muted">
                  Encrypts a test item, clears the local key session, then verifies recovery using both your passphrase and 12-word phrase.
                </p>
                <input
                  type="password"
                  required
                  value={drillPass}
                  onChange={(e) => setDrillPass(e.target.value)}
                  placeholder="Your passphrase"
                  aria-label="Drill passphrase"
                  className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
                />
                <input
                  type="text"
                  required
                  value={drillPhrase}
                  onChange={(e) => setDrillPhrase(e.target.value)}
                  placeholder="Your 12-word recovery phrase"
                  aria-label="Drill recovery phrase"
                  className="w-full min-h-[44px] rounded-xl bg-page border border-line px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent"
                />
                <Button type="submit" variant="secondary" disabled={busy} className="w-full text-xs">
                  {busy ? 'Running drill...' : 'Run recovery drill'}
                </Button>
              </form>
            )}
            {drillSteps.length > 0 && (
              <ul className="space-y-1 text-xs text-muted">
                {drillSteps.map((step) => (
                  <li key={step.id} className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-accent" /> {step.label}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* One-time migration */}
          <div className="pt-3 border-t border-line space-y-2.5">
            <p className="text-xs text-accent">Encrypt existing items</p>
            <p className="text-xs text-muted">
              Encrypts existing plaintext Private Drawer items and letters you wrote, verifies decryption in memory, and keeps original plaintext columns intact until you run the separate manual SQL nulling script.
            </p>
            <Button
              variant="primary"
              disabled={busy || !keyState.recovery_drill_passed_at || !unlocked}
              onClick={() => void handleMigrateExisting()}
              className="w-full text-xs"
            >
              {busy ? 'Encrypting...' : 'Encrypt existing items'}
            </Button>
            {migrationSummary && (
              <p className="text-xs text-fg bg-page border border-line rounded-xl px-3 py-2">
                {migrationSummary}
              </p>
            )}
          </div>
        </div>
      )}

      {statusMessage && (
        <p className="text-xs text-fg bg-page border border-line rounded-xl px-3 py-2">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p
          role="alert"
          className="text-xs text-fg bg-accent-alt border border-line rounded-xl px-3 py-2"
        >
          {errorMessage}
        </p>
      )}
    </Card>
  );
}
