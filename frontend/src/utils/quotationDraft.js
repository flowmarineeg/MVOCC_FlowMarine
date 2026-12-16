// Keeps a half-filled quotation form while the user is on the "New client" page.
// In memory only (it can hold picked files), and forgotten after 30 minutes.
const TTL_MS = 30 * 60 * 1000
const drafts = new Map()

export const stashDraft = (path, data) => drafts.set(path, { ...data, at: Date.now() })
export const readDraft = (path) => {
  const d = drafts.get(path)
  return d && Date.now() - d.at < TTL_MS ? d : null
}
export const dropDraft = (path) => drafts.delete(path)
export const setDraftClient = (path, client) => {
  const d = drafts.get(path)
  if (d) d.client = client
}

// the form as it was left, with the client created on the other page filled in
export const applyDraft = ({ form, client }) =>
  client
    ? { ...form, customerType: 'new', customer: client._id, clientName: client.name, contactPerson: '', contactPhone: client.phone || '', contactEmail: client.email || '' }
    : form
