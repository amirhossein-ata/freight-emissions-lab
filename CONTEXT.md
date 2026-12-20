# Freight Emissions

Measuring the greenhouse gas emissions of moving a customer's goods, so the customer can see, compare, and report them.

## Language

**Customer**:
The company that pays to have goods moved and whose emissions are reported. Every shipment belongs to exactly one customer.
_Avoid_: Client, shipper account, user

**Shipment**:
One consignment of goods that a customer pays to move from an origin to a destination as a unit, with a single weight and one or more legs.
_Avoid_: Order, booking, consignment, load

**Direction**:
Whether a shipment's goods come to the customer (inbound) or leave the customer (outbound), always from the customer's point of view. Inbound counts as Scope 3 Category 4, outbound as Category 9.
_Avoid_: Import, export, flow

**Reference**:
The customer's own identifier for a shipment, such as their purchase order or booking number. Unique within one customer; two customers may use the same reference.
_Avoid_: Shipment number, tracking number, order id

**Leg**:
One stretch of a shipment's journey on a single transport mode, from one location to another. A shipment's legs are numbered from 1, and each leg starts where the previous one ended.
_Avoid_: Segment, hop, stage

**Transport mode**:
The kind of transport a leg uses: sea, air, rail, or road. Each leg has exactly one, and emission factors are given per transport mode. New modes (such as inland waterway) may be added later.
_Avoid_: Mode of transport, vehicle type, carrier type

**Tonne-kilometre**:
The unit of freight work: moving one tonne of goods one kilometre. A leg's tonne-kilometres are its distance times the shipment's weight in tonnes.
_Avoid_: tkm, ton-km, freight volume

**Emission factor**:
How much greenhouse gas one tonne-kilometre on a given transport mode produces, in grams CO2e. It has two values, tank-to-wheel and well-to-wheel, and a source that says where it came from.
_Avoid_: Emission rate, intensity, coefficient

**Tank-to-wheel**:
The emissions released at the vehicle itself, from burning fuel. An electric train has none, so its tank-to-wheel emission factor is zero.
_Avoid_: TTW, direct emissions, exhaust emissions

**Well-to-wheel**:
The emissions of tank-to-wheel plus those of producing and delivering the fuel or electricity. It is never smaller than tank-to-wheel.
_Avoid_: WTW, lifecycle emissions, total emissions

**Location**:
A place a leg starts or ends, such as a port or a city, with a name and coordinates. Locations are added deliberately, never created by a shipment request.
_Avoid_: Place, node, port, stop

**Location code**:
A short code a location is known by, such as the UN/LOCODE `NLRTM` for Rotterdam. A location can have several codes over time, and a request may name a location by any of them. Exactly one code per location is its primary code, the one responses show.
_Avoid_: Location id, port code, LOCODE (as a general name)

**Distance**:
The length in kilometres of a leg, worked out from its two locations by one swappable method and copied onto the leg when it is created, so a later change of method never alters past shipments.
_Avoid_: Route length, mileage

**Factor version**:
One row of the emission factor table for a mode, valid from a date until the next row for that mode starts. A leg uses the version in force on its shipment date.
_Avoid_: Factor revision, factor snapshot

**Result**:
The emissions calculated for a leg, tied to the exact factor version that produced it. A recalculation adds a new result with the next version number for its leg and never replaces an old one; the result with the highest version is the leg's current result.
_Avoid_: Emission record, output, calculation

**Data quality**:
A label on each result saying how its factor was obtained. Default means an industry-average factor from the factor table; primary means measured data for that specific trip, such as a carrier's fuel figures. In slice 1 every result is default.
_Avoid_: Accuracy, confidence, data grade

**Emissions status**:
Whether a shipment's emissions are ready: pending (the worker has not finished), calculated, or failed (the worker gave up after 3 attempts). It is stored on the shipment, and the page polls while it is pending.
_Avoid_: Calculation state, job status, progress

**Event**:
A record that something happened to a shipment, such as its creation, sent out so that whoever needs to react can do so. An event names the shipment but does not carry its details; readers look those up, so they always see current data. Each event has a type and a version of its shape.
_Avoid_: Message, notification, job

**Event id**:
The unique identifier of one event, created together with the shipment so that a repeat of the same event can be recognised and ignored. It identifies the event, never the shipment: a recalculation is a new event with a new id.
_Avoid_: Message id, request id, shipment id

**Outbox**:
A table where an event is written in the same transaction as the change it describes, so the change and its event are saved together or not at all. A separate relay process later sends each unsent row to Kafka and marks it sent; a crash in between sends the same event again, never loses it.
_Avoid_: Event queue, pending events table, job table

**Processed event**:
A record that the worker has already handled one event, kept so that a repeat of the same event is skipped. It is written in the same transaction as the result, so it exists exactly when the work was done.
_Avoid_: Seen event, deduplication record, receipt

**Attempt**:
One try by the worker to calculate the emissions for one event. Attempts are counted per event and the count is written before the try, so a crash during an attempt still counts. After 3 attempts the shipment's emissions status becomes failed.
_Avoid_: Retry, run, execution

**Dead-letter topic**:
A separate Kafka topic, `shipment-event.dead-letter`, that receives an event the worker gave up on, with the error attached. It is a best-effort copy for people to inspect; the shipment's failed status in Postgres is the source of truth, except for events too malformed to name a shipment, which leave no other record.
_Avoid_: Error queue, failure topic, DLQ
