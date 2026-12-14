import { useState } from 'react'

export function useLocalSave() {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save(write: () => Promise<void>) {
    if (saving) return false
    setSaving(true)
    setError('')
    try {
      await write()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save on this device. Please retry.')
      return false
    } finally {
      setSaving(false)
    }
  }

  return { saving, save, error }
}
