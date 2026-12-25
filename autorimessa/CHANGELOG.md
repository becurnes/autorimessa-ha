# Changelog

## 2.1.1

- Web e Companion mostrano i sei impianti più vicini entro 5 km, ordinati per distanza. La ricerca per comune e via accetta anche la virgola.
- Stessa anagrafica locale e stessi permessi. Nessuna modifica al database o alle porte di rete.

## 2.1.0

- Companion 0.3 può allegare uno scontrino JPEG e registrare il pagamento, il prezzo unitario e il distributore. La posizione è usata solo per la ricerca su richiesta.
- Scadenze per data o chilometri, con ripetizioni e completamento anche su iPhone. Nuovi campi di ricorrenza sul web.
- Il permesso di scrittura già attivo comprende ora queste funzioni. Limite richieste di rifornimento 2 MiB. Nessuna porta aggiuntiva. Nessuna migrazione. Eseguire prima un backup.

## 2.0.4

- Companion supporta HTTPS su un indirizzo IPv4 privato nella sottorete autorizzata, senza DNS. Il certificato deve includere quell’indirizzo nel campo SAN di tipo IP. L’accesso tramite nome DNS resta compatibile.
- Il collegamento tra i due servizi in modalità IP richiede rendiCo 1.10.2 e Autorimessa 2.0.4. Copiare il solo certificato pubblico di rendiCo nella cartella di configurazione di Autorimessa come rendico-public.pem. Gli invii non confermati restano in coda.
- Nessuna migrazione dei dati. Le porte e le scritture restano disattivate per impostazione predefinita. Creare un backup prima di aggiornare.

## 2.0.3

- Collegamento facoltativo a Companion per iPhone per consultare i veicoli, le scadenze e gli ultimi rifornimenti.
- Con la scrittura abilitata, un pieno registrato dall’iPhone passa a rendiCo tramite la coda del garage. Il controllo della revisione evita di sovrascrivere modifiche concorrenti.
- Accesso HTTPS e scritture disattivati per impostazione predefinita. Il collegamento cifrato con rendiCo richiede la versione 1.10.1 e la configurazione di entrambi i servizi. Prima di aggiornare, crea un backup.

## 2.0.2

- Moduli leggibili su iPhone con tema scuro, con campi e pulsanti coordinati.
- Promemoria per veicolo se manca la scadenza della revisione, da tre mesi prima della data e dopo la scadenza.

## 2.0.1

- Riepilogo mobile allineato al prototipo con icone originali, grafico dei consumi e azioni rapide.
- Desktop allineato al prototipo con anagrafica, barra dei comandi, registri e tabelle compatte.
- Riepilogo e grafici collegati allo storico del veicolo. Preferenze già salvate mantenute sul dispositivo.
- Schema SQLite e formato di backup compatibili con la versione 2.0.0.

## 2.0.0

- Due interfacce web selezionabili sul dispositivo, con apertura automatica in base allo schermo.
- Mobile con navigazione inferiore, riepilogo ordinabile, dettaglio delle attività e tema scuro.
- Desktop con menu superiori, registri filtrabili e ordinabili, pannelli affiancati e schede di lavoro.
- Anagrafica modificabile, archivio documentale e statistiche per periodo.
- Esportazione CSV dei registri filtrati e stampa della vista desktop.
- Manifest web e icona per la schermata Home sui browser compatibili.
- Backend, formato SQLite e backup compatibili con Autorimessa 1.4.1.
