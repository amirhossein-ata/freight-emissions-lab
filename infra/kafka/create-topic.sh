#!/usr/bin/env bash
# Creates the Kafka topics explicitly, because the broker runs with topic auto-create off.
# Safe to run again: an existing topic keeps its partitions, and its retention is set back to the value here.
set -euo pipefail

bootstrap_server="${KAFKA_BOOTSTRAP_SERVER:-localhost:9092}"
kafka_bin="/opt/kafka/bin"

thirty_day_millisecond=2592000000
ninety_day_millisecond=7776000000

create_topic() {
  local topic="$1"
  local partition_count="$2"
  local retention_millisecond="$3"

  "$kafka_bin/kafka-topics.sh" --bootstrap-server "$bootstrap_server" \
    --create --if-not-exists \
    --topic "$topic" \
    --partitions "$partition_count" \
    --replication-factor 1 \
    --config "retention.ms=$retention_millisecond"

  "$kafka_bin/kafka-configs.sh" --bootstrap-server "$bootstrap_server" \
    --alter --entity-type topics --entity-name "$topic" \
    --add-config "retention.ms=$retention_millisecond"

  local partition_count_actual
  partition_count_actual="$("$kafka_bin/kafka-topics.sh" --bootstrap-server "$bootstrap_server" \
    --describe --topic "$topic" | grep -c "Partition: ")"
  if [ "$partition_count_actual" = "$partition_count" ]; then
    echo "Topic $topic ready: $partition_count partitions, retention $retention_millisecond milliseconds"
  else
    echo "Topic $topic has $partition_count_actual partitions, expected $partition_count. Changing it moves shipments between partitions; do it by hand." >&2
    exit 1
  fi
}

create_topic "shipment-event" 3 "$thirty_day_millisecond"
create_topic "shipment-event.dead-letter" 3 "$ninety_day_millisecond"
