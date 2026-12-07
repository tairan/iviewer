#!/usr/bin/env python3
"""Generate the project and shared scheme with Python's standard library."""
import hashlib
import json
from pathlib import Path
import xml.etree.ElementTree as ET

project_dir = Path(__file__).resolve().parents[1] / 'macOS/iViewer.xcodeproj'
version = (project_dir.parent.parent / 'VERSION').read_text().strip()
base_config = 'Config/Base.xcconfig'
if f'MARKETING_VERSION = {version}' not in (project_dir.parent / base_config).read_text().splitlines():
    raise SystemExit('VERSION and Base.xcconfig disagree. Run scripts/bump-version.sh.')
objects = {}


def uid(label):
    return hashlib.sha256(label.encode()).hexdigest()[:24].upper()


def add(kind, label, **fields):
    key = uid(f'{kind}/{label}')
    objects[key] = dict(isa=kind, **fields)
    return key


def settings(owner, common, debug=None):
    configs = []
    for name in ('Debug', 'Release'):
        values = common | ((debug or {}) if name == 'Debug' else {})
        reference = {'baseConfigurationReference': source(base_config, 'text.xcconfig')} if owner == 'project' else {}
        configs.append(add('XCBuildConfiguration', f'{owner}/{name}', name=name, buildSettings=values, **reference))
    return add('XCConfigurationList', owner, buildConfigurations=configs,
               defaultConfigurationIsVisible=0, defaultConfigurationName='Release')


app, preview, unit, ui = 'iViewer', 'iViewerQuickLook', 'iViewerTests', 'iViewerUITests'
# Target name, product, product type, file type, sources, bundled web directory.
def swift_sources(target):
    root = project_dir.parent
    return [str(path.relative_to(root)) for path in sorted((root / target).rglob('*.swift'))]


targets = [
    (app, '.app', 'application', 'wrapper.application', swift_sources(app), 'WebApp'),
    (preview, '.appex', 'app-extension', 'wrapper.app-extension', swift_sources(preview), 'QuickLook'),
    (unit, '.xctest', 'bundle.unit-test', 'wrapper.cfbundle', swift_sources(unit) + ['iViewerQuickLook/QuickLookRenderer.swift'], None),
    (ui, '.xctest', 'bundle.ui-testing', 'wrapper.cfbundle', swift_sources(ui), None),
]
project = uid('PBXProject/iViewer')
package = add('XCLocalSwiftPackageReference', 'core', relativePath='iViewerCore')
files = {}
products = {}


def source(path, kind):
    if path not in files:
        files[path] = add('PBXFileReference', path, path=path, sourceTree='<group>', lastKnownFileType=kind)
    return files[path]


def dependency(owner, other):
    target = uid('PBXNativeTarget/' + other)
    proxy = add('PBXContainerItemProxy', owner + other, containerPortal=project, proxyType=1,
                remoteGlobalIDString=target, remoteInfo=other)
    return add('PBXTargetDependency', owner + other, target=target, targetProxy=proxy)


for name, suffix, _, kind, _, _ in targets:
    products[name] = add('PBXFileReference', name + suffix, explicitFileType=kind,
                         path=name + suffix, sourceTree='BUILT_PRODUCTS_DIR', includeInIndex=0)

for name, suffix, target_type, _, sources, web_dir in targets:
    phases = []
    dependencies = []
    packages = []
    frameworks = []
    resources = []
    bundle_suffix = {app: '', preview: '.QuickLook', unit: '.Tests', ui: '.UITests'}[name]
    config = dict(PRODUCT_NAME='$(TARGET_NAME)', PRODUCT_BUNDLE_IDENTIFIER='$(IVIEWER_BUNDLE_ID_PREFIX)' + bundle_suffix)

    def build_file(path, kind):
        return add('PBXBuildFile', f'{name}/{path}', fileRef=source(path, kind))

    def phase(kind, entries, **extra):
        phases.append(add(kind, name, buildActionMask=2147483647, files=entries,
                          runOnlyForDeploymentPostprocessing=0, **extra))

    phase('PBXSourcesBuildPhase', [build_file(path, 'sourcecode.swift') for path in sources])
    if web_dir:
        product = add('XCSwiftPackageProductDependency', name, package=package, productName='iViewerCore')
        packages.append(product)
        frameworks.append(add('PBXBuildFile', name + '/core', productRef=product))
        resources = [build_file(f'{name}/Resources/{web_dir}', 'folder'),
                     build_file(f'{name}/Resources/PrivacyInfo.xcprivacy', 'text.xml')]
        resources.extend(build_file(f'{name}/Resources/{file}', 'text') for file in ('LICENSE', 'THIRD_PARTY_NOTICES.txt'))
        source(f'{name}/Info.plist', 'text.plist.xml')
        source(f'{name}/{name}.entitlements', 'text.plist.entitlements')
        config.update(INFOPLIST_FILE=f'{name}/Info.plist', CODE_SIGN_ENTITLEMENTS=f'{name}/{name}.entitlements',
                      ENABLE_APP_SANDBOX='YES', ENABLE_HARDENED_RUNTIME='YES',
                      PROVISIONING_PROFILE_SPECIFIER='$(IVIEWER_' + ('APP' if name == app else 'QUICKLOOK') + '_PROFILE)')
    if name == app:
        resources.append(build_file('iViewer/Resources/Assets.xcassets', 'folder.assetcatalog'))
        config.update(ASSETCATALOG_COMPILER_APPICON_NAME='AppIcon')
        resources.extend(build_file(f'iViewer/Resources/{lang}.lproj', 'folder') for lang in ['en', 'zh-Hans'])
    if name == preview:
        config.update(APPLICATION_EXTENSION_API_ONLY='YES', SKIP_INSTALL='YES')
    if name in (unit, ui):
        config.update(GENERATE_INFOPLIST_FILE='YES', SKIP_INSTALL='YES')
        dependencies.append(dependency(name, app))
    if name == unit:
        resources += [build_file('../fixtures/' + fixture, kind) for fixture, kind in [
            ('01-gfm-basics.md', 'text'), ('02-diagrams-all.md', 'text'),
            ('03-math-latex.md', 'text'), ('04-local-assets', 'folder'), ('05-slidev-deck.md', 'text'),
            ('06-xss-security.md', 'text'), ('07-large-5mb.md', 'text')]]
        config.update(TEST_HOST='$(BUILT_PRODUCTS_DIR)/iViewer.app/Contents/MacOS/iViewer', BUNDLE_LOADER='$(TEST_HOST)')
    if name == ui:
        resources.append(build_file('../fixtures', 'folder'))
        config.update(TEST_TARGET_NAME=app)
    phase('PBXFrameworksBuildPhase', frameworks)
    phase('PBXResourcesBuildPhase', resources)
    if name == app:
        dependencies.append(dependency(app, preview))
        embedded = add('PBXBuildFile', 'embedded preview', fileRef=products[preview], settings={'ATTRIBUTES': ['RemoveHeadersOnCopy']})
        phase('PBXCopyFilesBuildPhase', [embedded], dstPath='', dstSubfolderSpec=13, name='Embed App Extensions')
    add('PBXNativeTarget', name, name=name, productName=name, productReference=products[name],
        productType='com.apple.product-type.' + target_type, dependencies=dependencies, buildPhases=phases,
        buildRules=[], packageProductDependencies=packages, buildConfigurationList=settings(name, config))

groups = [add('PBXGroup', name, name=name, sourceTree='<group>',
              children=[ref for path, ref in files.items() if path.startswith(name + '/')])
          for name in (app, preview, unit, ui)]
product_group = add('PBXGroup', 'Products', name='Products', children=list(products.values()), sourceTree='<group>')
config_group = add('PBXGroup', 'Config', name='Config', sourceTree='<group>', children=[
    source('Config/' + name + '.xcconfig', 'text.xcconfig') for name in ('Base', 'Development', 'DeveloperID', 'AppStore')])
main = add('PBXGroup', 'root', children=groups + [config_group, product_group], sourceTree='<group>')
common = dict(SDKROOT='macosx', SWIFT_VERSION='5.0', ARCHS=['arm64', 'x86_64'], ONLY_ACTIVE_ARCH='NO',
              CODE_SIGN_INJECT_BASE_ENTITLEMENTS='NO', CLANG_ENABLE_MODULES='YES', SWIFT_OPTIMIZATION_LEVEL='-O')
add('PBXProject', 'iViewer', mainGroup=main, productRefGroup=product_group, projectDirPath='', projectRoot='',
    developmentRegion='en', knownRegions=['en', 'zh-Hans', 'Base'], compatibilityVersion='Xcode 14.0',
    packageReferences=[package], targets=[uid('PBXNativeTarget/' + t[0]) for t in targets],
    buildConfigurationList=settings('project', common, dict(ENABLE_TESTABILITY='YES', SWIFT_ACTIVE_COMPILATION_CONDITIONS='DEBUG', CODE_SIGN_INJECT_BASE_ENTITLEMENTS='YES', SWIFT_OPTIMIZATION_LEVEL='-Onone', ONLY_ACTIVE_ARCH='YES')),
    attributes=dict(BuildIndependentTargetsInParallel='YES', LastUpgradeCheck='1600',
                    TargetAttributes={uid('PBXNativeTarget/' + t): {'TestTargetID': uid('PBXNativeTarget/' + app)} for t in (unit, ui)}))


def openstep(value, depth=0):
    pad = '\t' * depth
    if isinstance(value, dict):
        return '{\n' + ''.join(f'{pad}\t{json.dumps(k)} = {openstep(v, depth+1)};\n' for k, v in value.items()) + pad + '}'
    if isinstance(value, list):
        return '(\n' + ''.join(f'{pad}\t{openstep(v, depth+1)},\n' for v in value) + pad + ')'
    return json.dumps(value)


project_dir.mkdir(exist_ok=True)
pbx = dict(archiveVersion=1, classes={}, objectVersion=56, objects=objects, rootObject=project)
(project_dir / 'project.pbxproj').write_text('// !$*UTF8*$!\n' + openstep(pbx) + '\n')

scheme = ET.Element('Scheme', LastUpgradeVersion='1600', version='1.7')

def reference(parent, name, suffix):
    ET.SubElement(parent, 'BuildableReference', BuildableIdentifier='primary', BlueprintIdentifier=uid('PBXNativeTarget/' + name),
                  BuildableName=name + suffix, BlueprintName=name, ReferencedContainer='container:iViewer.xcodeproj')

build = ET.SubElement(scheme, 'BuildAction', parallelizeBuildables='YES', buildImplicitDependencies='YES')
entry = ET.SubElement(ET.SubElement(build, 'BuildActionEntries'), 'BuildActionEntry',
                      **{'buildFor' + mode: 'YES' for mode in ('Testing', 'Running', 'Profiling', 'Archiving', 'Analyzing')})
reference(entry, app, '.app')
test = ET.SubElement(scheme, 'TestAction', buildConfiguration='Debug', shouldUseLaunchSchemeArgsEnv='YES')
testables = ET.SubElement(test, 'Testables')
for name in (unit, ui):
    reference(ET.SubElement(testables, 'TestableReference', skipped='NO'), name, '.xctest')
for action, configuration in [('LaunchAction', 'Debug'), ('ProfileAction', 'Release')]:
    run = ET.SubElement(scheme, action, buildConfiguration=configuration)
    reference(ET.SubElement(run, 'BuildableProductRunnable', runnableDebuggingMode='0'), app, '.app')
ET.SubElement(scheme, 'AnalyzeAction', buildConfiguration='Debug')
ET.SubElement(scheme, 'ArchiveAction', buildConfiguration='Release', revealArchiveInOrganizer='YES')
ET.indent(scheme)
scheme_dir = project_dir / 'xcshareddata/xcschemes'
scheme_dir.mkdir(parents=True, exist_ok=True)
ET.ElementTree(scheme).write(scheme_dir / 'iViewer.xcscheme', encoding='UTF-8', xml_declaration=True)
