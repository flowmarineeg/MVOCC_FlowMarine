'use client'

import { useEffect, useState } from 'react'
import { FaPlus, FaTimes } from 'react-icons/fa'
import * as masterDataApi from '@/services/masterData'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/components/ui/Toast'
import { PageLoader } from '@/components/ui/Spinner'
import EmptyState from '@/components/ui/EmptyState'
import MasterDataTable from '@/components/masterdata/MasterDataTable'
import MasterDataForm from '@/components/masterdata/MasterDataForm'
import Modal from '@/components/ui/Modal'
import { COUNTRY_NAMES } from '@/constants/countries'

const capitalize = (v) => (v ? v.charAt(0).toUpperCase() + v.slice(1) : '')

// `fields` is either an array or a function of the loaded data (used when a
// field's select options come from another master-data list, e.g. Vessel → VO).
const ENTITIES = {
  containerTypes: {
    tabLabel: 'Container Types',
    singular: 'Container Type',
    fields: [
      { key: 'code', label: 'Code' },
      { key: 'label', label: 'Label' },
      { key: 'maxPayloadKg', label: 'Max Payload (kg)', type: 'number', required: false },
      { key: 'capacityCbm', label: 'Capacity (CBM)', type: 'number', required: false },
      { key: 'tareWeightKg', label: 'Tare Weight (kg)', type: 'number', required: false },
    ],
    get: () => masterDataApi.getContainerTypes(false),
    create: masterDataApi.createContainerType,
    update: masterDataApi.updateContainerType,
    toggle: masterDataApi.toggleContainerType,
    delete: masterDataApi.deleteContainerType,
  },
  ports: {
    tabLabel: 'Ports (POL / POD)',
    singular: 'Port',
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'code', label: 'Code (UN/LOCODE)' },
      { key: 'country', label: 'Country', type: 'select', options: COUNTRY_NAMES },
    ],
    get: () => masterDataApi.getPorts(false),
    create: masterDataApi.createPort,
    update: masterDataApi.updatePort,
    toggle: masterDataApi.togglePort,
    delete: masterDataApi.deletePort,
  },
  nvoccs: {
    tabLabel: 'Carriers',
    singular: 'Carrier',
    fields: (data) => [
      ...masterDataApi.partyFormFields({ codeLabel: 'Code', location: true, contractType: true }),
      { key: 'tradeLane', label: 'Trade Lane Covered', required: false, table: false },
      {
        key: 'portsServed', label: 'Ports Served (POD)', type: 'multiselect', required: false, table: false,
        options: (data.ports || []).map((p) => ({ value: p._id, label: `${p.code} — ${p.name}` })),
        hint: 'Leave all unticked if this carrier serves every port. A quotation only offers the carrier for the ports ticked here.',
      },
      {
        key: 'acceptsDg', label: 'Accepts Dangerous Goods', type: 'select', default: 'true', required: false,
        options: [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }],
        format: (item) => (item.acceptsDg === false ? 'No' : 'Yes'),
      },
      { key: 'defaultFreeTimeDays', label: 'Default Free Time (days)', type: 'number', required: false, table: false },
      { key: 'hblPrefix', label: 'HBL Number Prefix', required: false, table: false, hint: "Prefix of this carrier's HBL number series (e.g. FMX). Blank uses HBL." },
    ],
    get: () => masterDataApi.getNvoccs(false),
    create: masterDataApi.createNvocc,
    update: masterDataApi.updateNvocc,
    toggle: masterDataApi.toggleNvocc,
    delete: masterDataApi.deleteNvocc,
  },
  vesselOperators: {
    tabLabel: 'VO (Vessel Operators)',
    singular: 'Vessel Operator',
    fields: masterDataApi.partyFormFields({ codeLabel: 'VO Code' }),
    get: () => masterDataApi.getVesselOperators(false),
    create: masterDataApi.createVesselOperator,
    update: masterDataApi.updateVesselOperator,
    toggle: masterDataApi.toggleVesselOperator,
    delete: masterDataApi.deleteVesselOperator,
  },
  vessels: {
    tabLabel: 'Vessels',
    singular: 'Vessel',
    fields: (data) => [
      {
        key: 'vesselOperator',
        label: 'Vessel Operator (VO)',
        type: 'select',
        options: data.vesselOperators.map((vo) => ({ value: vo._id, label: `${vo.code} — ${vo.name}` })),
      },
      { key: 'name', label: 'Vessel Name' },
      { key: 'imoNumber', label: 'IMO Number', required: false },
    ],
    get: () => masterDataApi.getVessels(false),
    create: masterDataApi.createVessel,
    update: masterDataApi.updateVessel,
    toggle: masterDataApi.toggleVessel,
    delete: masterDataApi.deleteVessel,
  },
  depots: {
    tabLabel: 'Depots',
    singular: 'Depot',
    fields: masterDataApi.partyFormFields({ codeLabel: 'Depot Code', location: true, contractType: true }),
    get: () => masterDataApi.getDepots(false),
    create: masterDataApi.createDepot,
    update: masterDataApi.updateDepot,
    toggle: masterDataApi.toggleDepot,
    delete: masterDataApi.deleteDepot,
  },
  customers: {
    tabLabel: 'Customers',
    singular: 'Customer',
    fields: masterDataApi.CUSTOMER_FORM_FIELDS,
    get: () => masterDataApi.getCustomers(false),
    create: masterDataApi.createCustomer,
    update: masterDataApi.updateCustomer,
    toggle: masterDataApi.toggleCustomer,
    delete: masterDataApi.deleteCustomer,
  },
  agents: {
    tabLabel: 'POD AGENTS',
    singular: 'Agent',
    fields: masterDataApi.partyFormFields({ codeLabel: 'Agent Code', codeRequired: false, location: true, contractType: true }),
    get: () => masterDataApi.getAgents(false),
    create: masterDataApi.createAgent,
    update: masterDataApi.updateAgent,
    toggle: masterDataApi.toggleAgent,
    delete: masterDataApi.deleteAgent,
  },
  parties: {
    tabLabel: 'Parties',
    singular: 'Party',
    fields: [
      {
        key: 'partyType',
        label: 'Party Type',
        type: 'select',
        options: [
          { value: 'shipper', label: 'Shipper' },
          { value: 'consignee', label: 'Consignee' },
          { value: 'notify', label: 'Notify' },
        ],
        format: (item) => capitalize(item.partyType),
      },
      ...masterDataApi.partyFormFields({ code: false, country: true }),
    ],
    get: () => masterDataApi.getParties(false),
    create: masterDataApi.createParty,
    update: masterDataApi.updateParty,
    toggle: masterDataApi.toggleParty,
    delete: masterDataApi.deleteParty,
  },
  packages: {
    tabLabel: 'Packages',
    singular: 'Package',
    fields: [{ key: 'name', label: 'Package Name' }],
    get: () => masterDataApi.getPackages(false),
    create: masterDataApi.createPackage,
    update: masterDataApi.updatePackage,
    toggle: masterDataApi.togglePackage,
    delete: masterDataApi.deletePackage,
  },
  units: {
    tabLabel: 'Units',
    singular: 'Unit',
    fields: [
      {
        key: 'type',
        label: 'Unit Type',
        type: 'select',
        options: [
          { value: 'length', label: 'Length' },
          { value: 'weight', label: 'Weight' },
        ],
        format: (item) => capitalize(item.type),
      },
      { key: 'name', label: 'Unit Name' },
      { key: 'symbol', label: 'Symbol' },
    ],
    get: () => masterDataApi.getUnits(false),
    create: masterDataApi.createUnit,
    update: masterDataApi.updateUnit,
    toggle: masterDataApi.toggleUnit,
    delete: masterDataApi.deleteUnit,
  },
}

const ENTITY_KEYS = Object.keys(ENTITIES)
const TABS = ENTITY_KEYS.map((key) => ({ key, label: ENTITIES[key].tabLabel }))
const EMPTY_DATA = Object.fromEntries(ENTITY_KEYS.map((k) => [k, []]))

const resolveFields = (entity, data) => (typeof entity.fields === 'function' ? entity.fields(data) : entity.fields)

export default function MasterDataPage() {
  const { permissions } = useAuth()
  const toast = useToast()
  const canCreate = permissions.includes('masterData:create')
  const canUpdate = permissions.includes('masterData:update')

  const [tab, setTab] = useState('containerTypes')
  const [data, setData] = useState(EMPTY_DATA)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const loadAll = () => {
    Promise.all(ENTITY_KEYS.map((key) => ENTITIES[key].get()))
      .then((lists) => setData(Object.fromEntries(ENTITY_KEYS.map((key, i) => [key, lists[i]]))))
      .catch((err) => toast(err.message, 'error'))
      .finally(() => setLoading(false))
  }

  // A mutation only ever affects the active tab's own list — no need to
  // re-fetch every entity type just to refresh one table.
  const reloadTab = (key) => {
    ENTITIES[key].get()
      .then((items) => setData((d) => ({ ...d, [key]: items })))
      .catch((err) => toast(err.message, 'error'))
  }

  useEffect(() => {
    loadAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const closeForm = () => {
    setFormOpen(false)
    setEditingItem(null)
    // a certificate may have been removed from inside the form
    if (tab === 'customers') reloadTab(tab)
  }

  // "New …" shows the add form above the table; pressing it again hides it
  const toggleCreate = () => {
    if (formOpen && !editingItem) return closeForm()
    setEditingItem(null)
    setFormOpen(true)
  }

  const switchTab = (key) => {
    setTab(key)
    setFormOpen(false)
    setEditingItem(null)
  }

  const openEdit = (item) => {
    setEditingItem(item)
    setFormOpen(true)
  }

  const handleSave = async (values) => {
    setSaving(true)
    try {
      const entity = ENTITIES[tab]
      if (editingItem) {
        await entity.update(editingItem._id, values)
        toast(`${entity.singular} updated`, 'success')
      } else {
        await entity.create(values)
        toast(`${entity.singular} created`, 'success')
      }
      setFormOpen(false)
      reloadTab(tab)
    } finally {
      setSaving(false)
    }
  }

  const handleToggle = async (item) => {
    setBusyId(item._id)
    try {
      await ENTITIES[tab].toggle(item._id)
      toast(item.isActive ? 'Deactivated' : 'Activated', 'success')
      reloadTab(tab)
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await ENTITIES[tab].delete(deleteTarget._id)
      toast(`${ENTITIES[tab].singular} deleted`, 'success')
      setDeleteTarget(null)
      reloadTab(tab)
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setDeleting(false)
    }
  }

  const activeEntity = ENTITIES[tab]
  const activeItems = activeEntity ? data[tab] : []
  const activeFields = resolveFields(activeEntity, data)

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-4 border-b border-line pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-muted">Reference Data</p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-ink">Master Data</h1>
          <p className="mt-1 text-sm text-muted">Ports, carriers, vessel operators, vessels, depots, customers, agents, parties, packages, and units</p>
        </div>
        {canCreate && activeEntity && (
          <button
            onClick={toggleCreate}
            aria-expanded={formOpen && !editingItem}
            className="flex items-center gap-2 self-start bg-rust px-4 py-2.5 text-sm font-semibold text-card transition-colors hover:bg-rust-dark"
          >
            {formOpen && !editingItem ? <><FaTimes /> Hide form</> : <><FaPlus /> New {activeEntity.singular}</>}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1 border-b border-line" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => switchTab(t.key)}
            role="tab"
            aria-selected={tab === t.key}
            className="tab px-4 py-2.5 text-xs font-semibold"
          >
            {t.label}
          </button>
        ))}
      </div>

      {formOpen && !loading && (
        <MasterDataForm
          key={`${tab}-${editingItem?._id || 'new'}`}
          onClose={closeForm}
          onSave={handleSave}
          item={editingItem}
          fields={activeFields}
          title={editingItem ? `Edit ${activeEntity.singular}` : `New ${activeEntity.singular}`}
          saving={saving}
        />
      )}

      {loading ? (
        <PageLoader />
      ) : activeItems.length === 0 ? (
        <EmptyState
          title={`No ${activeEntity.tabLabel.toLowerCase()} yet`}
          message={canCreate ? `Add the first ${activeEntity.singular.toLowerCase()} to get started.` : 'Nothing on file yet.'}
        />
      ) : (
        <MasterDataTable
          items={activeItems}
          fields={activeFields}
          canUpdate={canUpdate}
          onEdit={openEdit}
          onToggle={handleToggle}
          onDeleteRequest={setDeleteTarget}
          busyId={busyId}
        />
      )}


      <Modal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title={`Delete this ${activeEntity?.singular.toLowerCase()}?`}
        message={`This will permanently delete "${deleteTarget?.name || deleteTarget?.code || deleteTarget?.label || ''}". This cannot be undone.`}
        confirmLabel="Delete"
        danger
        loading={deleting}
      />
    </div>
  )
}
