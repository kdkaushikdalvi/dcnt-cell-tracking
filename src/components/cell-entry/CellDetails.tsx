import { Link } from 'react-router-dom'
import { formatDateTime, formatReading } from '../../lib/format'
import type { ProductionEntry } from '../../types'

/** Everything recorded for one cell: entry fields, module/pack, tester results and line traceability. */
export default function CellDetails({ entry }: { entry: ProductionEntry }) {
  return (
    <>
      <dl className="entry-details">
        <div><dt>Cell</dt><dd>{entry.cell}</dd></div>
        <div><dt>Chemistry</dt><dd>{entry.chemistry}</dd></div>
        <div><dt>Cell Type</dt><dd>{entry.cellType}</dd></div>
        <div><dt>Make</dt><dd>{entry.make}</dd></div>
        <div><dt>Testing Person / Employee Code</dt><dd>{entry.testingPersonEmployeeCode}</dd></div>
        <div><dt>Helper</dt><dd>{entry.helper || '—'}</dd></div>
        {entry.moduleCode && <div><dt>Module</dt><dd><Link to="/modules">{entry.moduleCode}</Link></dd></div>}
        {entry.packCode && <div><dt>Pack</dt><dd><Link to="/packs">{entry.packCode}</Link></dd></div>}
        <div><dt>Voltage</dt><dd>{formatReading(entry.voltage ?? entry.traceability?.ocv, 'V')}</dd></div>
        <div><dt>IR</dt><dd>{formatReading(entry.ir ?? entry.traceability?.ir, 'mΩ')}</dd></div>
        <div><dt>Date and Time</dt><dd>{formatDateTime(entry.dateTime)}</dd></div>
      </dl>
      {entry.testResult && (
        <>
          <h3 className="entry-details-heading">Charge/discharge test</h3>
          <dl className="entry-details">
            <div><dt>Capacity</dt><dd>{formatReading(entry.testResult.capacityAh, 'Ah')}</dd></div>
            <div><dt>Energy</dt><dd>{formatReading(entry.testResult.energyWh, 'Wh')}</dd></div>
            <div><dt>End voltage</dt><dd>{formatReading(entry.testResult.endVoltage, 'V')}</dd></div>
            <div><dt>Cabinet / Channel</dt><dd>{entry.testResult.cabinet || '—'} / {entry.testResult.channel || '—'}</dd></div>
            <div><dt>Test started</dt><dd>{entry.testResult.startedAt ? formatDateTime(entry.testResult.startedAt) : '—'}</dd></div>
            <div><dt>Test ended</dt><dd>{entry.testResult.endedAt ? formatDateTime(entry.testResult.endedAt) : '—'}</dd></div>
            <div><dt>Step</dt><dd>{entry.testResult.step}</dd></div>
            <div><dt>Source file</dt><dd>{entry.testResult.sourceFile}</dd></div>
          </dl>
        </>
      )}
      {entry.traceability && (
        <>
          <h3 className="entry-details-heading">Line traceability</h3>
          <dl className="entry-details">
            <div><dt>Grade</dt><dd>{entry.traceability.grade || '—'}</dd></div>
            <div><dt>NG reasons</dt><dd>{entry.traceability.ngReasons || '—'}</dd></div>
            <div><dt>Thickness</dt><dd>{formatReading(entry.traceability.thickness, 'mm')} ({entry.traceability.thicknessResult || '—'})</dd></div>
            <div><dt>Testing pressure</dt><dd>{formatReading(entry.traceability.testingPressure, '')}</dd></div>
            <div><dt>Laser terminal</dt><dd>{entry.traceability.laserResult || '—'}</dd></div>
            <div><dt>OCV / IR</dt><dd>{formatReading(entry.traceability.ocv, 'V')} / {formatReading(entry.traceability.ir, 'mΩ')} ({entry.traceability.ocvIrResult || '—'})</dd></div>
            <div><dt>OCV-IR tested</dt><dd>{entry.traceability.ocvIrAt ? formatDateTime(entry.traceability.ocvIrAt) : '—'}</dd></div>
            <div><dt>Graded on conveyor</dt><dd>{entry.traceability.gradeAt ? formatDateTime(entry.traceability.gradeAt) : '—'}</dd></div>
            <div><dt>Source file</dt><dd>{entry.traceability.sourceFile}</dd></div>
          </dl>
        </>
      )}
    </>
  )
}
