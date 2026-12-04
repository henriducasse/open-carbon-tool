import { useState, useEffect, useMemo } from 'react'
import { readAllProjets } from '../lib/store'
import { computeYearSnapshot, regrouperParAnnee } from '../utils/calculEngine'

export function useMultiYearData(workdir, currentProjetPath, currentProjet, currentLignes, enabled) {
  const [otherProjets, setOtherProjets] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!enabled || !workdir) return
    let cancelled = false

    async function fetchData() {
      setLoading(true)
      const projets = await readAllProjets(workdir)
      if (cancelled) return
      const others = projets.filter(p => p.path !== currentProjetPath)
      setOtherProjets(others)
      setLoading(false)
    }

    fetchData().catch(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [enabled, workdir, currentProjetPath])

  const { snapshots, doublons } = useMemo(() => {
    if (!enabled) return { snapshots: [], doublons: [] }

    const currentSnapshot = {
      ...computeYearSnapshot({ ...currentProjet, id: currentProjetPath }, currentLignes),
      nom: currentProjet?.nom || '',
      fichier: currentProjetPath?.split(/[\\/]/).pop() || '',
    }
    const otherSnapshots = otherProjets.map(proj => ({
      ...computeYearSnapshot({ ...proj.projet, id: proj.path }, proj.lignes),
      nom: proj.projet?.nom || '',
      fichier: proj.name || '',
    }))

    // Un projet sans année de référence ne peut pas être placé sur l'axe
    // temporel ; deux bilans de la même année sont signalés, pas fusionnés.
    return regrouperParAnnee([currentSnapshot, ...otherSnapshots], currentProjetPath)
  }, [enabled, currentProjet, currentProjetPath, currentLignes, otherProjets])

  return { snapshots, doublons, loading }
}
