import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import PinGate from '../components/PinGate.jsx'
import { usePlanning, LEGACY_OCC_FIELDS } from '../context/PlanningContext.jsx'
import { MOIS_NOMS } from '../data/planning.js'

const MOIS_OPTIONS = [1,2,3,4,5,6,7,8,9,10,11,12]

const FORM_EMPTY = {
  num: '',
  label: '',
  mois: new Date().getMonth() + 1,
  annee: new Date().getFullYear(),
  elisaPresente: false,
}

export default function Admin() {
  const navigate = useNavigate()
  const {
    semaines, loading,
    getMoisPlanning, isMonthArchived, archiveMonth, unarchiveMonth,
    getTachesMensuellesMois, getTachesHebdoSemaine,
    addTacheHebdo, deleteTacheHebdo, seedTachesHebdo,
    addSemaine, updateSemaine, deleteSemaine, seedSemaines,
    addTacheMensuelle, deleteTacheMensuelle, seedTachesMensuelles,
  } = usePlanning()

  const [form, setForm] = useState(FORM_EMPTY)
  const [saving, setSaving] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [occEdits, setOccEdits] = useState({})
  const [confirmTache, setConfirmTache] = useState(null)
  const [confirmTacheHebdo, setConfirmTacheHebdo] = useState(null)
  // Formulaire d'ajout par semaine : { '<semaineId>': 'label en cours', ... }
  const [newTacheHebdoBySemaine, setNewTacheHebdoBySemaine] = useState({})
  // Formulaire d'ajout par mois : { '5-2026': 'label en cours', ... }
  const [newTacheByMois, setNewTacheByMois] = useState({})
  const [showArchived, setShowArchived] = useState(false)
  const saveTimeout = useRef({})

  if (loading) return <div className="page-loading">Chargement…</div>

  const moisPlanning = getMoisPlanning()
  const archivedCount = moisPlanning.filter(({ mois, annee }) => isMonthArchived(mois, annee)).length
  const visibleMois = moisPlanning.filter(({ mois, annee }) =>
    showArchived || !isMonthArchived(mois, annee)
  )

  // ── Occurrences ───────────────────────────────────────────────────────────

  function getNathysOcc(s, taskId) {
    const def = s.nathysOccurrences ?? (s.elisaPresente ? 3 : 4)
    const field = `occNathys_${taskId}`
    const legacyField = LEGACY_OCC_FIELDS[taskId]?.nathys
    return occEdits[s.id]?.[field] ?? s[field] ?? (legacyField ? s[legacyField] : undefined) ?? def
  }

  function getElisaOcc(s, taskId) {
    const def = s.elisaOccurrences ?? 4
    const field = `occElisa_${taskId}`
    const legacyField = LEGACY_OCC_FIELDS[taskId]?.elisa
    return occEdits[s.id]?.[field] ?? s[field] ?? (legacyField ? s[legacyField] : undefined) ?? def
  }

  // Sauvegarde immédiate avec debounce 600ms — plus fiable que onBlur sur mobile
  function handleOccChange(s, field, rawVal) {
    const val = Number(rawVal)
    setOccEdits(prev => ({ ...prev, [s.id]: { ...prev[s.id], [field]: val } }))
    const key = `${s.id}-${field}`
    clearTimeout(saveTimeout.current[key])
    saveTimeout.current[key] = setTimeout(() => {
      updateSemaine(s.id, { [field]: val }).catch(err =>
        alert('Erreur sauvegarde : ' + err.message)
      )
    }, 600)
  }

  // ── Semaines CRUD ─────────────────────────────────────────────────────────

  async function handleAdd(e) {
    e.preventDefault()
    if (!form.num || !form.label) return
    const num = Number(form.num)
    if (semaines.some(s => s.num === num)) {
      alert(`La semaine S${num} existe déjà.`)
      return
    }
    setSaving(true)
    try {
      await addSemaine({
        num,
        label: form.label,
        mois: Number(form.mois),
        annee: Number(form.annee),
        elisaPresente: form.elisaPresente,
      })
      setForm(FORM_EMPTY)
    } catch (err) {
      alert('Erreur : ' + err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleToggleElisa(s) {
    try { await updateSemaine(s.id, { elisaPresente: !s.elisaPresente }) }
    catch (err) { alert('Erreur : ' + err.message) }
  }

  async function handleDelete(s) {
    if (confirm === s.id) {
      try { await deleteSemaine(s.id) } catch (err) { alert('Erreur : ' + err.message) }
      setConfirm(null)
    } else {
      setConfirm(s.id)
    }
  }

  async function handleSeed() {
    setSaving(true)
    try { await seedSemaines() }
    catch (err) { alert('Erreur : ' + err.message) }
    finally { setSaving(false) }
  }

  // ── Tâches hebdomadaires CRUD (par semaine) ───────────────────────────────

  async function handleAddTacheHebdo(e, semaineId) {
    e.preventDefault()
    const label = (newTacheHebdoBySemaine[semaineId] ?? '').trim()
    if (!label) return
    setSaving(true)
    try {
      await addTacheHebdo(label, semaineId)
      setNewTacheHebdoBySemaine(prev => ({ ...prev, [semaineId]: '' }))
    } catch (err) {
      alert('Erreur : ' + err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteTacheHebdo(t) {
    if (confirmTacheHebdo === t.id) {
      try { await deleteTacheHebdo(t.id) } catch (err) { alert('Erreur : ' + err.message) }
      setConfirmTacheHebdo(null)
    } else {
      setConfirmTacheHebdo(t.id)
    }
  }

  async function handleSeedTacheHebdo(semaineId) {
    setSaving(true)
    try { await seedTachesHebdo(semaineId) }
    catch (err) { alert('Erreur : ' + err.message) }
    finally { setSaving(false) }
  }

  // ── Tâches mensuelles CRUD ────────────────────────────────────────────────

  function moisKey(mois, annee) { return `${mois}-${annee}` }

  async function handleAddTache(e, mois, annee) {
    e.preventDefault()
    const key = moisKey(mois, annee)
    const label = (newTacheByMois[key] ?? '').trim()
    if (!label) return
    setSaving(true)
    try {
      await addTacheMensuelle(label, mois, annee)
      setNewTacheByMois(prev => ({ ...prev, [key]: '' }))
    } catch (err) {
      alert('Erreur : ' + err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteTache(t) {
    if (confirmTache === t.id) {
      try { await deleteTacheMensuelle(t.id) } catch (err) { alert('Erreur : ' + err.message) }
      setConfirmTache(null)
    } else {
      setConfirmTache(t.id)
    }
  }

  async function handleSeedTaches(mois, annee) {
    setSaving(true)
    try { await seedTachesMensuelles(mois, annee) }
    catch (err) { alert('Erreur : ' + err.message) }
    finally { setSaving(false) }
  }

  // ── Archivage ─────────────────────────────────────────────────────────────

  async function handleArchive(mois, annee) {
    try { await archiveMonth(mois, annee) }
    catch (err) { alert('Erreur : ' + err.message) }
  }

  async function handleUnarchive(mois, annee) {
    try { await unarchiveMonth(mois, annee) }
    catch (err) { alert('Erreur : ' + err.message) }
  }

  // ── Rendu ─────────────────────────────────────────────────────────────────

  return (
    <PinGate user="parents">
      <div className="page page-parents">
        <header className="page-header">
          <button className="back-btn" onClick={() => navigate('/parents')}>← Retour</button>
          <h2>🔧 Planning</h2>
        </header>

        {semaines.length === 0 && (
          <div className="admin-empty">
            <p>Aucune semaine configurée.</p>
            <button className="btn-seed" onClick={handleSeed} disabled={saving}>
              Initialiser mai – juin 2026
            </button>
          </div>
        )}

        {archivedCount > 0 && (
          <button
            className="admin-show-archived-btn"
            onClick={() => setShowArchived(v => !v)}
          >
            {showArchived
              ? `Masquer les mois archivés`
              : `Voir les mois archivés (${archivedCount})`}
          </button>
        )}

        {visibleMois.map(({ mois, annee }) => {
          const weeks = semaines.filter(s => s.mois === mois && s.annee === annee)
          const archived = isMonthArchived(mois, annee)
          const key = moisKey(mois, annee)
          const newLabel = newTacheByMois[key] ?? ''
          const tachesMois = getTachesMensuellesMois(mois, annee)

          return (
            <section key={key} className={`admin-month ${archived ? 'admin-month-archived' : ''}`}>
              {/* En-tête du mois */}
              <div className="admin-month-header">
                <h3 className="section-title">{MOIS_NOMS[mois]} {annee}</h3>
                {archived ? (
                  <button className="admin-unarchive-btn" onClick={() => handleUnarchive(mois, annee)}>
                    ↩ Désarchiver
                  </button>
                ) : (
                  <button className="admin-archive-btn" onClick={() => handleArchive(mois, annee)}>
                    📦 Archiver
                  </button>
                )}
              </div>

              {/* Semaines */}
              <div className="admin-weeks">
                {weeks.map(s => {
                  const weekTaches = getTachesHebdoSemaine(s.id)
                  const newTacheHebdoLabel = newTacheHebdoBySemaine[s.id] ?? ''
                  return (
                  <div key={s.id} className="admin-week-card">
                    <div className="admin-week-row">
                      <span className="admin-week-num">S{s.num}</span>
                      <span className="admin-week-label">{s.label}</span>
                      <button
                        className={`admin-elisa-toggle ${s.elisaPresente ? 'present' : 'absent'}`}
                        onClick={() => handleToggleElisa(s)}
                      >
                        {s.elisaPresente ? '🦋 Elisa présente' : '— Elisa absente'}
                      </button>
                      <button
                        className={`admin-del-btn ${confirm === s.id ? 'confirm' : ''}`}
                        onClick={() => handleDelete(s)}
                      >
                        {confirm === s.id ? 'Confirmer ?' : '🗑'}
                      </button>
                    </div>

                    <div className="admin-week-occurrences">
                      {weekTaches.length === 0 ? (
                        <p className="admin-occ-hint">Aucune tâche hebdomadaire pour cette semaine.</p>
                      ) : (
                        <>
                          <div className="admin-occ-row">
                            <span className="admin-occ-user">🌸 Nathys</span>
                            {weekTaches.map(t => {
                              const tid = t.taskId ?? t.id
                              return (
                                <span key={t.id} className="admin-occ-pair">
                                  <span className="admin-occ-task">{t.label}</span>
                                  <input
                                    className="admin-occ-input"
                                    type="number" min="0" max="7"
                                    value={getNathysOcc(s, tid)}
                                    onChange={e => handleOccChange(s, `occNathys_${tid}`, e.target.value)}
                                  />
                                </span>
                              )
                            })}
                            <span className="admin-occ-unit">× / sem.</span>
                          </div>
                          {s.elisaPresente && (
                            <div className="admin-occ-row">
                              <span className="admin-occ-user">🦋 Elisa</span>
                              {weekTaches.map(t => {
                                const tid = t.taskId ?? t.id
                                return (
                                  <span key={t.id} className="admin-occ-pair">
                                    <span className="admin-occ-task">{t.label}</span>
                                    <input
                                      className="admin-occ-input"
                                      type="number" min="0" max="7"
                                      value={getElisaOcc(s, tid)}
                                      onChange={e => handleOccChange(s, `occElisa_${tid}`, e.target.value)}
                                    />
                                  </span>
                                )
                              })}
                              <span className="admin-occ-unit">× / sem.</span>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* Gestion des tâches hebdomadaires de cette semaine */}
                    <div className="admin-week-tasks-manage">
                      {weekTaches.length === 0 && (
                        <button className="btn-seed" onClick={() => handleSeedTacheHebdo(s.id)} disabled={saving}>
                          Initialiser "Mettre la table" / "Débarrasser"
                        </button>
                      )}
                      {weekTaches.length > 0 && (
                        <div className="admin-mensuel-list">
                          {weekTaches.map(t => (
                            <div key={t.id} className="admin-mensuel-row">
                              <span className="admin-mensuel-label">{t.label}</span>
                              <button
                                className={`admin-del-btn ${confirmTacheHebdo === t.id ? 'confirm' : ''}`}
                                onClick={() => handleDeleteTacheHebdo(t)}
                              >
                                {confirmTacheHebdo === t.id ? 'Confirmer ?' : '🗑'}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      <form className="admin-mensuel-form" onSubmit={e => handleAddTacheHebdo(e, s.id)}>
                        <input
                          type="text"
                          className="admin-mensuel-input"
                          placeholder="Nouvelle tâche pour cette semaine…"
                          value={newTacheHebdoLabel}
                          onChange={e => setNewTacheHebdoBySemaine(prev => ({ ...prev, [s.id]: e.target.value }))}
                        />
                        <button
                          type="submit"
                          className="btn-add-semaine"
                          disabled={saving || !newTacheHebdoLabel.trim()}
                        >
                          Ajouter
                        </button>
                      </form>
                    </div>
                  </div>
                  )
                })}
              </div>

              {/* Tâches mensuelles — même encart sur chaque mois */}
              <div className="admin-mensuel-block">
                <div className="admin-mensuel-title">📅 Tâches mensuelles</div>

                {tachesMois.length === 0 ? (
                  <div className="admin-mensuel-empty">
                    <p>Aucune tâche mensuelle.</p>
                    <button className="btn-seed" onClick={() => handleSeedTaches(mois, annee)} disabled={saving}>
                      Initialiser les 4 tâches par défaut
                    </button>
                  </div>
                ) : (
                  <div className="admin-mensuel-list">
                    {tachesMois.map(t => (
                      <div key={t.id} className="admin-mensuel-row">
                        <span className="admin-mensuel-label">{t.label}</span>
                        <button
                          className={`admin-del-btn ${confirmTache === t.id ? 'confirm' : ''}`}
                          onClick={() => handleDeleteTache(t)}
                        >
                          {confirmTache === t.id ? 'Confirmer ?' : '🗑'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <form className="admin-mensuel-form" onSubmit={e => handleAddTache(e, mois, annee)}>
                  <input
                    type="text"
                    className="admin-mensuel-input"
                    placeholder="Nouvelle tâche mensuelle…"
                    value={newLabel}
                    onChange={e => setNewTacheByMois(prev => ({ ...prev, [key]: e.target.value }))}
                  />
                  <button
                    type="submit"
                    className="btn-add-semaine"
                    disabled={saving || !newLabel.trim()}
                  >
                    Ajouter
                  </button>
                </form>
              </div>
            </section>
          )
        })}

        {/* Ajouter une semaine */}
        <section className="admin-add-section">
          <h3 className="section-title">Ajouter une semaine</h3>
          <form className="admin-form" onSubmit={handleAdd}>
            <div className="admin-form-row">
              <label>
                N° semaine
                <input
                  type="number" min="1" max="53"
                  value={form.num}
                  onChange={e => setForm(f => ({ ...f, num: e.target.value }))}
                  required
                />
              </label>
              <label>
                Dates
                <input
                  type="text"
                  placeholder="ex: 7 – 13 juil. 2026"
                  value={form.label}
                  onChange={e => setForm(f => ({ ...f, label: e.target.value }))}
                  required
                />
              </label>
            </div>
            <div className="admin-form-row">
              <label>
                Mois
                <select value={form.mois} onChange={e => setForm(f => ({ ...f, mois: Number(e.target.value) }))}>
                  {MOIS_OPTIONS.map(m => <option key={m} value={m}>{MOIS_NOMS[m]}</option>)}
                </select>
              </label>
              <label>
                Année
                <input
                  type="number" min="2026" max="2099"
                  value={form.annee}
                  onChange={e => setForm(f => ({ ...f, annee: Number(e.target.value) }))}
                />
              </label>
              <label className="admin-elisa-check">
                <input
                  type="checkbox"
                  checked={form.elisaPresente}
                  onChange={e => setForm(f => ({ ...f, elisaPresente: e.target.checked }))}
                />
                Elisa présente
              </label>
            </div>
            <button type="submit" className="btn-add-semaine" disabled={saving}>Ajouter</button>
          </form>
        </section>
      </div>
    </PinGate>
  )
}
