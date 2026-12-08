# Autorimessa per Home Assistant

Garage personale per registrare rifornimenti, spese, manutenzioni e scadenze da iPhone e Mac. Il database SQLite risiede sul dispositivo che esegue Home Assistant.

[Aggiungi il repository al tuo Home Assistant](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fbecurnes%2Fautorimessa-ha)

1. Conferma l’aggiunta nello store di Home Assistant OS. In alternativa apri **Impostazioni → App → Installa app → ⋮ → Repository** e inserisci `https://github.com/becurnes/autorimessa-ha`.
2. Cerca **Autorimessa**, installala e avviala. Attiva **Mostra nella barra laterale**. Mantieni attiva la modalità di protezione.
3. Per limitare l’accesso a un singolo amministratore, nella configurazione dell’app imposta **utente_autorizzato** al nome utente di login di Home Assistant, salva e riavvia.
4. Apri **Interfaccia web**. Aggiungi un veicolo oppure scegli **Importa storico** e seleziona un backup personale in formato Autorimessa. Ogni utente ha il proprio garage.
5. Fuori casa apri Home Assistant dal tuo indirizzo Nabu Casa e seleziona **Autorimessa**. Puoi usare l’autenticazione a due fattori di Home Assistant.

## Dati e sicurezza

Il servizio accetta soltanto richieste dal proxy Ingress del Supervisor con un’identità utente. Tutti i percorsi applicano questi controlli. Il componente non richiede porte pubblicate, privilegi sull’host o accesso alle API amministrative. Il processo web gira con UID e GID 10001. La directory privata dei dati ha permessi 0700 e il database 0600. Il profilo AppArmor predefinito è abilitato.

Le scritture richiedono JSON e un header applicativo. Le revisioni impediscono la sovrascrittura silenziosa di modifiche concorrenti. Il server limita le dimensioni delle richieste. Immagine base e dipendenza Python sono fissate tramite digest e hash.

Includi Autorimessa nei backup cifrati di Home Assistant. Puoi esportare un singolo garage da **Dati e backup**. Il JSON esportato è in chiaro e può contenere documenti e posizioni.
## Rifornimenti da Autorimessa
Installa rendiCo 1.9 e Autorimessa 1.2 o successivi dai rispettivi repository. Genera una password casuale di almeno 32 caratteri nel tuo gestore password. Copiala nella configurazione di rendiCo in **chiave_autorimessa** e in quella di Autorimessa in **chiave_rendico**, poi salva e riavvia entrambe le app. Il collegamento usa la rete interna di Home Assistant. Se hai configurato un utente autorizzato in rendiCo, usa quel login anche in Autorimessa.

Quando registri un nuovo rifornimento, indica se hai già ricevuto il rimborso completo. Un pieno da rimborsare viene diviso tra Mamma e Papà. Per un pieno saldato, in rendiCo apri le spese del mese e scegli il pagatore: l’attribuzione registra spesa e versamento per quella persona. I movimenti bancari contabilizzati con data operazione e importo uguali vengono collegati quando la corrispondenza è unica in entrambe le direzioni. In caso di ambiguità usa **Collega esistente**. Lo stato è visibile nei movimenti del mese dopo il salvataggio del file. Per inviare un rifornimento storico, aprilo, rispondi alla domanda sul rimborso e salva.

## Consumi, indirizzi e scontrini

In **Statistiche**, ogni intervallo va da un pieno completo al successivo dello stesso carburante. L’app usa le letture del contachilometri e somma quantità e importi dei rabbocchi intermedi e del pieno di chiusura. Il costo/km riguarda il carburante. Per ogni intervallo l’app confronta consumo e costo/km con il precedente intervallo calcolabile per lo stesso carburante, se disponibile.

Durante un rifornimento puoi scegliere **Distributori vicini a me** oppure cercare per comune, nome o indirizzo. Il primo metodo richiede HTTPS e il permesso di geolocalizzazione: il browser invia una posizione approssimata solo ad Autorimessa. Home Assistant scarica l’[anagrafica degli impianti attivi del MIMIT](https://www.mimit.gov.it/index.php/it/open-data/elenco-dataset/carburanti-prezzi-praticati-e-anagrafica-degli-impianti) alla prima ricerca e la aggiorna al bisogno, al massimo una volta a settimana se il download riesce. Il MIMIT riceve solo la richiesta del file pubblico. I dati del distributore restano modificabili.

Puoi allegare una foto a rifornimenti, manutenzioni e spese. Gli scatti leggibili dal browser vengono ridimensionati automaticamente. Le immagini sono archiviate a parte sullo stesso Home Assistant e sono incluse sia nel backup dell’app sia nell’esportazione JSON. In **Diario → Scontrino** puoi anche scaricare una copia o usare la condivisione del dispositivo, quando disponibile.

Per rimuovere una voce, in **Diario → dettaglio → Modifica** scegli **Elimina** e conferma. Viene rimossa anche l’eventuale foto allegata. Quando elimini un rifornimento sincronizzato, rendiCo rimuove la relativa registrazione e mantiene disponibili i movimenti bancari importati. Per sincronizzare la cancellazione occorre rendiCo 1.10.0 o successivo.

## Autorimessa 2.0

- Fino a 700 px di larghezza si apre **Mobile**. Il riepilogo mostra consumo degli ultimi 30 giorni, spese del mese e prossima scadenza, con registrazione rapida. Gli indicatori si possono modificare e riordinare nelle impostazioni. Da **Veicoli** si raggiungono scadenze e documenti.
- Con una finestra più larga si apre **Desktop** sull’anagrafica, con menu, barra dei comandi, schede dei registri e ultimi movimenti. Il comando **Salva** scarica il backup del garage. **Strumenti → Affianca o chiudi anagrafica** mantiene a vista i dati del veicolo. Le prime 60 righe del registro vengono mostrate subito. **Mostra altre registrazioni** prosegue l’elenco, mentre il CSV comprende tutte le righe filtrate.
- Da **Impostazioni → Interfaccia** si può forzare una vista. Modalità, tema e indicatori si salvano nel browser di quel dispositivo. I dati del garage, invece, seguono l’utente di Home Assistant.
- **Documenti** raccoglie i file allegati al veicolo e gli scontrini delle registrazioni. I PDF e le immagini aggiunti al veicolo possono pesare fino a 4 MB per file e sono inclusi nel backup. Il garage ha un limite complessivo di 16 MiB per richiesta di salvataggio. Le foto degli scontrini continuano a usare l’archivio separato.
- Manifest e icona consentono al browser di proporre l’aggiunta alla schermata Home quando supportata. L’apertura dipende dalla validità della sessione e del percorso Ingress. Se Home Assistant chiede di autenticarsi, riapri Autorimessa dal pannello di Home Assistant. I dati restano disponibili durante una sessione online autenticata.

### Aggiornamento e ripristino

La versione 2.0.1 usa lo stesso schema SQLite e lo stesso formato di backup della 2.0.0. Prima di aggiornare, crea un backup cifrato di Home Assistant che includa Autorimessa. Dopo l’aggiornamento apri l’app da Home Assistant, seleziona un veicolo e verifica il diario, uno scontrino e lo stato dell’integrazione con rendiCo. Ripeti il controllo dall’accesso remoto abituale.

Per tornare alla 2.0.0, esporta prima il garage se hai registrato nuove attività dopo l’aggiornamento. Ripristina la versione 2.0.0 di Autorimessa dal backup precedente tramite Home Assistant, quindi verifica l’accesso. L’importazione del JSON sostituisce il garage dell’utente. Verifica eventuali movimenti inviati a rendiCo dopo il backup prima di ripristinare lo storico, perché ripristinare Autorimessa agisce solo sul suo archivio.

### Struttura del frontend

`app.js` contiene accesso ai dati, salvataggi, moduli e integrazioni. `workspace.js` dispone le stesse operazioni in due navigazioni distinte. Mobile parte dal riepilogo e apre i record in una pagina di dettaglio. Desktop mantiene registri, dettagli e anagrafica nello stesso ambiente di lavoro. Schede e pannelli evitano sovrapposizioni e consentono di gestire il focus con la tastiera. Il server continua a servire app e API soltanto attraverso Ingress.
