# Kit del marchio «Dove vanno i nostri soldi?»

Qui ci sono i file pronti da usare per i profili social, per la stampa e per chi scrive del progetto. Non modificarli a mano: si rigenerano tutti con `npm run brand:generate` e la CI controlla che corrispondano al disegno (`npm run brand:check`).

## Il marchio

È una D. Lo stelo sono le entrate; la pancia è un mezzo grafico a ciambella con le quote reali della spesa pubblica italiana per funzione nel 2024 (Eurostat COFOG):

- protezione sociale 42,2%, lo spicchio rosso;
- servizi generali 15,4%;
- sanità 13,2%;
- tutto il resto 29,2%.

Il marchio ha sempre 4 spicchi, a ogni dimensione. Quando è piccolo cambiano solo lo spessore e i tagli, più larghi perché restino leggibili.

## Colori

| Colore | Hex | RGB | Uso |
| --- | --- | --- | --- |
| Verde | `#0b8a57` | 11, 138, 87 | stelo e spicchi |
| Rosso | `#e63027` | 230, 48, 39 | spicchio della protezione sociale e «?» del nome |
| Inchiostro | `#111418` | 17, 20, 24 | nome su fondo chiaro |
| Bianco | `#ffffff` | 255, 255, 255 | nome su fondo scuro |
| Notte | `#0e0e10` | 14, 14, 16 | fondo di icone, avatar e copertine |

Verde e rosso sono gli stessi su fondo bianco e su fondo nero: superano 3:1 di contrasto su entrambi. Cambia solo il colore del nome, inchiostro sul chiaro e bianco sullo scuro. Su fondi colorati o fotografie usa il marchio bianco o nero.

## Social

| File | Dove usarlo |
| --- | --- |
| `social/avatar-scuro-1024.png` | immagine del profilo, su tutti i social; il marchio resta dentro il ritaglio circolare |
| `social/avatar-chiaro-1024.png` | stessa cosa su fondo bianco, se il profilo è già pieno di scuro |
| `social/profilo-x-fondo-bianco-400.png` | immagine del profilo di X, su fondo bianco |
| `social/profilo-x-fondo-nero-400.png` | immagine del profilo di X, su fondo nero |
| `social/profilo-x-trasparente-400.png` | immagine del profilo di X, con fondo trasparente |
| `social/profilo-instagram-fondo-bianco-1080.png` | immagine del profilo di Instagram, su fondo bianco |
| `social/profilo-instagram-fondo-nero-1080.png` | immagine del profilo di Instagram, su fondo nero |
| `social/profilo-instagram-trasparente-1080.png` | immagine del profilo di Instagram, con fondo trasparente |
| `social/profilo-linkedin-fondo-bianco-400.png` | immagine del profilo di LinkedIn, su fondo bianco |
| `social/profilo-linkedin-fondo-nero-400.png` | immagine del profilo di LinkedIn, su fondo nero |
| `social/profilo-linkedin-trasparente-400.png` | immagine del profilo di LinkedIn, con fondo trasparente |
| `social/copertina-x-1500x500.png` | copertina di X |
| `social/copertina-linkedin-1584x396.png` | copertina della pagina LinkedIn |
| `social/copertina-facebook-1640x624.png` | copertina di Facebook |
| `social/anteprima-link-scura-1200x630.png` | anteprima dei link: è l'immagine che il sito usa già |
| `social/anteprima-link-chiara-1200x630.png` | versione chiara, per post o newsletter su fondo scuro |

Nelle copertine il gruppo marchio + nome è centrato e lascia libero l'angolo in basso a sinistra, dove le piattaforme sovrappongono la foto del profilo.

## Logo

Ogni file esiste in SVG (vettoriale: per la stampa e per chi impagina) e in PNG con fondo trasparente (marchio alto 480 px).

| File | Contenuto |
| --- | --- |
| `logo/dvns-logo-orizzontale-fondo-chiaro.svg` | marchio e nome su una riga, per fondi chiari |
| `logo/dvns-logo-orizzontale-fondo-scuro.svg` | marchio e nome su una riga, per fondi scuri |
| `logo/dvns-logo-verticale-fondo-chiaro.svg` | marchio sopra, nome su due righe, per fondi chiari |
| `logo/dvns-logo-verticale-fondo-scuro.svg` | marchio sopra, nome su due righe, per fondi scuri |
| `marchio/dvns-marchio-colori.svg` | solo il marchio, verde e rosso, su qualsiasi fondo chiaro o scuro |
| `marchio/dvns-marchio-nero.svg` | solo il marchio, nero, per stampa a un colore e fondi chiari colorati |
| `marchio/dvns-marchio-bianco.svg` | solo il marchio, bianco, per foto e fondi scuri colorati |

## Regole d'uso

- Spazio libero intorno al marchio: almeno la larghezza dello stelo, cioè un quinto dell'altezza della D.
- Dimensione minima: 16 px di altezza sullo schermo, 6 mm in stampa. Sotto i 64 px di altezza usa le versioni per schermo in `public/brand/`, che hanno tagli più larghi.
- Non cambiare i colori, non ruotare la D e non spostare il rosso su un altro spicchio. Il rosso indica la quota più grande, e le quote sono dati veri.
- Il nome è in Geist, già convertito in tracciati: non serve il font installato.

## Per chi sviluppa

Geometria e colori del marchio stanno in `src/lib/brand/mark.ts`; il sito lo disegna con il componente `BrandMark`. Favicon, icone dell'app e master SVG usati dal sito sono in `public/brand/` e `src/app/`. Lo script `scripts/brand/generate-icons.mjs` produce sia quei file sia questa cartella.
