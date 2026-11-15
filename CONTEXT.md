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
