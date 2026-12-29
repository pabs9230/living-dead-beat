# living-dead-beat
A experimental project for a online game space


## Docker images

The game has two: the page and the game server.

```bash
docker build --target client -t living-dead-beat-client:local .
docker build --target server -t living-dead-beat-server:local .
```

The page expects the server at `/ws` on its own host, so they run together behind the cluster gateway.

## Cluster

The manifests for all Nocturne apps live in the [`nocturne-portfolio`](https://github.com/pabs9230/nocturne-portfolio) repo, whose README covers local, network and production setup. With the images of all apps built, run from that repo:

```bash
kubectl apply -k k8s/local
```

The game opens at http://game.nocturne.localhost. After rebuilding: `kubectl -n nocturne rollout restart deployment game-client game-server`.
