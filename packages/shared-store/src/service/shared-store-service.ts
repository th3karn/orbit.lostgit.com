import type { OrbitIndexStore } from "@orbit/indexer";
import type { PackageStore, Project, ProjectStoreAssociation } from "@orbit/types";
import { comparePathVolumes } from "../capabilities/filesystem.js";
import { discoverPnpmStore, type DiscoverStoreOptions } from "../discovery/store-discovery.js";

/**
 * Coordinates shared package store discovery, multi-volume project associations,
 * and read-only store diagnostics without modifying package manager global configs.
 */
export class SharedStoreService {
  private readonly store: OrbitIndexStore | null;

  constructor(indexStore: OrbitIndexStore | null = null) {
    this.store = indexStore;
  }

  async discoverForProject(options: DiscoverStoreOptions): Promise<PackageStore | null> {
    const discovered = await discoverPnpmStore(options);
    if (discovered && this.store) {
      this.store.phase4.upsertPackageStore(discovered);
      await this.store.flush();
    }
    return discovered;
  }

  async associateProjectsWithStore(params: {
    projects: readonly Project[];
    pkgStore: PackageStore;
  }): Promise<{ associations: ProjectStoreAssociation[]; updatedStore: PackageStore }> {
    const associations: ProjectStoreAssociation[] = [];
    const crossVolumePaths: string[] = [];
    const associatedIds: string[] = [];

    for (const proj of params.projects) {
      const cmp = await comparePathVolumes(proj.path, params.pkgStore.identity.canonicalPath);
      const warnings: string[] = [];
      if (!cmp.sameVolume) {
        crossVolumePaths.push(proj.path);
        warnings.push(
          `Project volume (${cmp.volumeA ?? "unknown"}) differs from store volume (${cmp.volumeB ?? "unknown"}). Hard-link sharing unavailable; configure a store on this volume to avoid copy fallback.`,
        );
      }
      associatedIds.push(proj.id);

      const assoc: ProjectStoreAssociation = {
        projectId: proj.id,
        projectPath: proj.path,
        projectVolumeId: cmp.volumeA,
        storeId: params.pkgStore.identity.storeId,
        storePath: params.pkgStore.identity.storePath,
        storeVolumeId: cmp.volumeB,
        sameVolume: cmp.sameVolume,
        recommendedMethod: cmp.sameVolume ? "auto" : "copy",
        warnings,
      };
      associations.push(assoc);
      if (this.store) {
        this.store.phase4.upsertProjectStoreAssociation(assoc);
      }
    }

    const updatedStore: PackageStore = {
      ...params.pkgStore,
      associatedProjectIds: associatedIds,
      crossVolumeProjectPaths: crossVolumePaths,
    };

    if (this.store) {
      this.store.phase4.upsertPackageStore(updatedStore);
      await this.store.flush();
    }

    return { associations, updatedStore };
  }
}
