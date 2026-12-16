'use client'

import { motion } from 'framer-motion'
import Link from 'next/link'
import { FaEye } from 'react-icons/fa'

export default function StockOverviewTable({ rows = [] }) {
  return (
    <div className="overflow-x-auto border border-ink/25 bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b-2 border-ink text-left font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            <th className="px-4 py-3">Container Type</th>
            <th className="px-4 py-3">Carrier</th>
            <th className="px-4 py-3">Depot</th>
            <th className="px-4 py-3">Available</th>
            <th className="px-4 py-3">Total</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <motion.tr
              key={`${row.containerType._id}-${row.nvocc._id}-${row.depot._id}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: Math.min(i * 0.03, 0.3) }}
              className="border-b border-line last:border-0 hover:bg-paper/70 transition-colors"
            >
              <td className="px-4 py-3 text-ink">{row.containerType.code} — {row.containerType.label}</td>
              <td className="px-4 py-3 text-ink">{row.nvocc.name}</td>
              <td className="px-4 py-3 text-ink">{row.depot.name}</td>
              <td className="px-4 py-3 font-mono text-ink">{row.available}</td>
              <td className="px-4 py-3 font-mono text-muted">{row.total}</td>
              <td className="px-4 py-3">
                <div className="flex items-center justify-end">
                  <Link
                    href={`/stock/containers/${row.containerType._id}/${row.nvocc._id}/${row.depot._id}`}
                    className="flex h-8 w-8 items-center justify-center text-muted transition-colors hover:bg-ink/5 hover:text-ink"
                    title="View containers"
                    aria-label={`View containers: ${row.containerType.code}, ${row.nvocc.name}, ${row.depot.name}`}
                  >
                    <FaEye className="text-xs" />
                  </Link>
                </div>
              </td>
            </motion.tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
