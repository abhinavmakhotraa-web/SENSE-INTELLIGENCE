import { Droplets, Fuel, Zap, Factory, Activity } from "lucide-react";
import type { ResourceSummary } from "../lib/api";

type Resource = "electricity" | "water" | "fuel";

type Props = {
  resources: ResourceSummary[];
  facilityCount: number;
  recordCount: number;
  dataScope: "measured" | "simulated" | "empty";
  onSelectResource: (resource: Resource) => void;
};

const resourceMeta = {
  electricity: { label: "POWER NETWORK", unitLabel: "Electricity", icon: Zap, className: "facility-power" },
  water: { label: "WATER SYSTEM", unitLabel: "Water", icon: Droplets, className: "facility-water" },
  fuel: { label: "FUEL STORAGE", unitLabel: "Fuel", icon: Fuel, className: "facility-fuel" },
} as const;

function amount(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);
}

export default function IndustrialFacilityModel({ resources, facilityCount, recordCount, dataScope, onSelectResource }: Props) {
  const values = (Object.keys(resourceMeta) as Resource[]).map(resource => ({
    resource,
    item: resources.find(entry => entry.resource_type === resource),
    meta: resourceMeta[resource],
  }));

  return (
    <div className="facility-visual" aria-label="Illustrated industrial facility with resource information panels">
      <div className="facility-visual-topline"><span><i /> FACILITY SYSTEM MAP</span><span>{dataScope === "simulated" ? "SIMULATED SAMPLE / NOT OPERATIONAL DATA" : dataScope === "measured" ? "MEASURED HISTORY / NOT A LIVE SENSOR FEED" : "NO DATA / AWAITING IMPORT"}</span></div>
      <div className="facility-scene">
        <div className="facility-grid-floor" aria-hidden="true" />
        <svg className="facility-blueprint" viewBox="0 0 760 430" role="img" aria-label="Isometric illustration of an industrial facility with production halls, storage tanks, chimneys and connected utility pipelines">
          <defs>
            <linearGradient id="facilityRoof" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff0e6" stopOpacity=".18"/><stop offset="1" stopColor="#ff6a22" stopOpacity=".035"/></linearGradient>
            <linearGradient id="facilityWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff9b62" stopOpacity=".15"/><stop offset="1" stopColor="#140d09" stopOpacity=".08"/></linearGradient>
            <linearGradient id="facilityTank" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffd0b2" stopOpacity=".22"/><stop offset="1" stopColor="#ff6a22" stopOpacity=".035"/></linearGradient>
            <filter id="facilityGlow"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
          </defs>
          <g className="facility-pipeline facility-pipeline-power"><path d="M90 292 L192 292 L230 254 L332 254 L368 218 L470 218 L510 258 L646 258"/><path d="M191 292 L191 336 L294 336"/></g>
          <g className="facility-pipeline facility-pipeline-water"><path d="M114 352 L230 352 L265 318 L420 318 L454 284 L590 284"/><path d="M420 318 L420 368 L516 368"/></g>
          <g className="facility-pipeline facility-pipeline-fuel"><path d="M575 128 L575 190 L534 231 L534 258"/></g>
          <g className="facility-hall">
            <path d="M180 188 L350 112 L512 188 L340 270 Z" fill="url(#facilityRoof)" stroke="#e8b69a" strokeOpacity=".55"/>
            <path d="M180 188 L340 270 L340 365 L180 282 Z" fill="url(#facilityWall)" stroke="#e8b69a" strokeOpacity=".35"/>
            <path d="M340 270 L512 188 L512 282 L340 365 Z" fill="#100b08" fillOpacity=".75" stroke="#e8b69a" strokeOpacity=".4"/>
            <path d="M212 202 L340 141 L475 205 L340 266 Z" fill="none" stroke="#ffc29e" strokeOpacity=".22"/>
            {[0,1,2,3].map(i => <path key={i} d={`M${215+i*30} ${205-i*14} L${215+i*30} ${295-i*14}`} stroke="#ffc29e" strokeOpacity=".18" />)}
            {[0,1,2,3,4].map(i => <path key={i} d={`M${355+i*29} ${263-i*14} L${355+i*29} ${357-i*14}`} stroke="#ffc29e" strokeOpacity=".18" />)}
            <path d="M278 238 L278 316 L309 332 L309 253 Z" fill="#ff7a32" fillOpacity=".12" stroke="#ffc09c" strokeOpacity=".38"/>
            <path d="M369 282 L402 266 L402 326 L369 342 Z" fill="#ff7a32" fillOpacity=".08" stroke="#ffc09c" strokeOpacity=".28"/>
          </g>
          <g className="facility-plant">
            <path d="M474 143 L506 128 L538 143 L506 159 Z" fill="url(#facilityRoof)" stroke="#e8b69a" strokeOpacity=".45"/>
            <path d="M474 143 L506 159 L506 218 L474 201 Z" fill="url(#facilityWall)" stroke="#e8b69a" strokeOpacity=".3"/>
            <path d="M506 159 L538 143 L538 201 L506 218 Z" fill="#120b08" stroke="#e8b69a" strokeOpacity=".3"/>
            <path d="M492 137 L492 79 L505 73 L505 132 M521 132 L521 94 L533 89 L533 126" fill="none" stroke="#d8a88d" strokeWidth="8" strokeOpacity=".42"/>
            <path d="M492 79 L505 73 M521 94 L533 89" stroke="#ff9a62" strokeWidth="2"/>
          </g>
          <g className="facility-tanks">
            {[0,1,2].map((i) => <g key={i} transform={`translate(${75+i*58} ${148-i*8})`}><ellipse cx="0" cy="0" rx="23" ry="10" fill="#20140e" stroke="#ffc09c" strokeOpacity=".5"/><path d="M-23 0 V67 C-23 80 23 80 23 67 V0" fill="url(#facilityTank)" stroke="#ffc09c" strokeOpacity=".4"/><ellipse cx="0" cy="67" rx="23" ry="10" fill="#120c08" stroke="#ffc09c" strokeOpacity=".4"/><path d="M-14 14 V57 M14 14 V57" stroke="#ffc09c" strokeOpacity=".13"/></g>)}
          </g>
          <g className="facility-substation"><path d="M570 236 L640 204 L699 233 L628 267 Z" fill="url(#facilityRoof)" stroke="#ffc09c" strokeOpacity=".4"/><path d="M570 236 L628 267 L628 324 L570 293 Z" fill="url(#facilityWall)" stroke="#ffc09c" strokeOpacity=".3"/><path d="M628 267 L699 233 L699 289 L628 324 Z" fill="#110b08" stroke="#ffc09c" strokeOpacity=".3"/><path d="M594 244 L594 289 M613 253 L613 299 M652 256 L652 311 M674 246 L674 300" stroke="#ffb58c" strokeOpacity=".45" strokeWidth="3"/></g>
          <g className="facility-nodes" filter="url(#facilityGlow)"><circle cx="194" cy="292" r="4"/><circle cx="420" cy="318" r="4"/><circle cx="534" cy="258" r="4"/></g>
          <g className="facility-labels"><text x="344" y="395">PRODUCTION HALL / A1</text><text x="74" y="105">STORAGE ARRAY</text><text x="565" y="180">UTILITY BLOCK</text></g>
        </svg>
        <div className="facility-callout facility-callout-power"><span className="facility-callout-line"/><span>01 / ELECTRICAL DISTRIBUTION</span></div>
        <div className="facility-callout facility-callout-water"><span className="facility-callout-line"/><span>02 / WATER CIRCULATION</span></div>
        <div className="facility-callout facility-callout-fuel"><span className="facility-callout-line"/><span>03 / FUEL SUPPLY</span></div>
        <div className="facility-model-caption"><Factory size={14}/><span>INDUSTRIAL CAMPUS</span><b>SPATIAL MODEL</b></div>
      </div>
      <div className="facility-resource-floats">
        {values.map(({ resource, item, meta }, index) => {
          const Icon = meta.icon;
          return <button key={resource} className={`facility-resource-float ${meta.className}`} onClick={() => onSelectResource(resource)} aria-label={`View ${meta.unitLabel} analytics`}>
            <span className="facility-float-top"><Icon size={14}/><small>{meta.label}</small><i /></span>
            <strong>{item ? amount(item.total_consumption) : "—"} <em>{item?.unit ?? "NO DATA"}</em></strong>
            <span className="facility-float-foot">{item ? `${item.record_count.toLocaleString()} observations` : "Awaiting imported data"} <b>{String(index + 1).padStart(2, "0")}</b></span>
          </button>;
        })}
      </div>
      <div className="facility-model-footer"><span><Activity size={13}/> {facilityCount} FACILITIES INDEXED</span><span>{recordCount.toLocaleString()} STORED OBSERVATIONS</span><span>SELECT A RESOURCE PANEL TO OPEN ITS ANALYTICS</span></div>
    </div>
  );
}
