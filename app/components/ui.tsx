"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, MapPin, Phone, X, ExternalLink, MessageCircle } from "lucide-react";
import { venueMapUrl, venueQuery, type Venue } from "@/lib/play";

export function Dialog({ title, description, children, onClose, scorekeeper = false }: {
  title: string; description?: string; children: ReactNode; onClose: () => void; scorekeeper?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog ref={dialog} className={`dialog${scorekeeper ? " scorekeeper-dialog" : ""}`} aria-labelledby="dialog-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="dialog-inner">
        <header className="dialog-header">
          <div><h2 id="dialog-title">{title}</h2>{description && <p>{description}</p>}</div>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={21} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function MapPreview({ query, link, name }: { query: string; link: string; name: string }) {
  const [opened, setOpened] = useState(false);
  return (
    <div className="location-map">
      {opened ? (
        <iframe title={`Map of ${name}`} src={`https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=15&output=embed`}
          loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
      ) : (
        <button type="button" className="map-cover" onClick={() => setOpened(true)}>
          <span className="map-pin"><MapPin size={22} /></span>
          <strong>Show map</strong>
        </button>
      )}
      <a className="text-link map-link" href={link} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /> Open in maps</a>
    </div>
  );
}

export function VenueDetails({ venue, host }: { venue: Venue; host: () => void }) {
  const query = venueQuery(venue);
  return (
    <div className="dialog-stack">
      <div className="location-line"><MapPin size={19} /><span>{venue.address}</span></div>
      {venue.description && <p>{venue.description}</p>}
      <MapPreview query={query} link={venueMapUrl(venue)} name={venue.name} />
      {(venue.telephone || venue.whatsapp) && <div className="contact-box">
        <div><strong>Venue bookings</strong><span>Contact the venue to check open slots.</span></div>
        {venue.telephone && <a href={`tel:${venue.telephone}`} className="button button-secondary"><Phone size={17} /> {venue.phone}</a>}
        {venue.whatsapp && <a href={venue.whatsapp} className="button button-secondary" target="_blank" rel="noopener noreferrer"><MessageCircle size={17} /> WhatsApp</a>}
      </div>}
      {venue.link && <a className="text-link" href={venue.link} target="_blank" rel="noopener noreferrer">{venue.sourceLabel} <ExternalLink size={15} /></a>}
      <button type="button" className="button button-primary wide" onClick={host}><CalendarDays size={18} /> Host open play here</button>
    </div>
  );
}
