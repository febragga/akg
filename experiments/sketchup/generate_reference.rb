# Run from the SketchUp Ruby console with load '.../generate_reference.rb'.
# Reads the current model and writes a local reference without changing it.
require 'json'
require 'fileutils'

module AKGSketchUpReference
  def self.safe_value(value, depth = 0)
    return nil if depth > 8
    case value
    when NilClass, TrueClass, FalseClass, Numeric, String then value
    when Array then value.map { |item| safe_value(item, depth + 1) }
    when Geom::Point3d, Geom::Vector3d then value.to_a.map(&:to_f)
    when Time then value.to_s
    else value.to_s
    end
  end

  def self.attributes(entity)
    (entity.attribute_dictionaries || []).each_with_object({}) do |dictionary, result|
      result[dictionary.name] = dictionary.each_pair.map { |name, value| [name, safe_value(value)] }.to_h
    end
  end

  def self.material(material)
    return nil unless material
    tex = material.texture
    { name: material.name, rgba: material.color.to_a, opacity: material.alpha,
      pixels: tex && [tex.image_width, tex.image_height], tileIn: tex && [tex.width.to_f, tex.height.to_f] }
  end

  def self.entity_row(entity)
    row = { type: entity.typename, id: entity.entityID, persistentId: entity.persistent_id, attributes: attributes(entity) }
    return row unless entity.is_a?(Sketchup::Drawingelement)
    row.merge!(tag: entity.layer.name, hidden: entity.hidden?, front: material(entity.material))
    case entity
    when Sketchup::Face
      texture = entity.get_UVHelper(true, true, Sketchup.create_texture_writer)
      row.merge!(areaIn2: entity.area, loops: entity.loops.map do |loop|
        { outer: loop.outer?, vertices: loop.vertices.map do |vertex|
          pt = vertex.position
          { pointIn: pt.to_a, frontUvq: texture.get_front_UVQ(pt).to_a, backUvq: texture.get_back_UVQ(pt).to_a }
        end }
      end, back: material(entity.back_material))
    when Sketchup::Edge
      row.merge!(soft: entity.soft?, smooth: entity.smooth?, endpointsIn: entity.vertices.map { |v| v.position.to_a })
    when Sketchup::Group, Sketchup::ComponentInstance
      row.merge!(name: entity.name, definition: entity.definition.guid, transform: entity.transformation.to_a)
    end
    row
  end

  def self.snapshot(model)
    bounds = model.bounds
    {
      application: Sketchup.version, units: model.options['UnitsOptions'].to_h,
      boundsIn: bounds.valid? ? [bounds.min.to_a, bounds.max.to_a] : nil, attributes: attributes(model),
      tags: model.layers.map { |tag| { name: tag.name, visible: tag.visible? } },
      materials: model.materials.map { |entry| material(entry) },
      scenes: model.pages.map do |page|
        camera = page.camera
        { name: page.name, useCamera: page.use_camera?, eyeIn: camera.eye.to_a, targetIn: camera.target.to_a,
          up: camera.up.to_a, perspective: camera.perspective?, fov: camera.perspective? ? camera.fov : nil,
          heightIn: camera.perspective? ? nil : camera.height.to_f }
      end,
      roots: model.entities.map { |entity| entity_row(entity) },
      definitions: model.definitions.map do |definition|
        { name: definition.name, guid: definition.guid, group: definition.group?, attributes: attributes(definition),
          entities: definition.entities.map { |entity| entity_row(entity) } }
      end
    }
  end

  def self.export
    directory = File.expand_path('../../geogenviewer/test-results/v013/oracle', __dir__)
    FileUtils.mkdir_p(directory)
    path = File.join(directory, 'sketchup-ruby-reference.json')
    File.write(path, JSON.pretty_generate(snapshot(Sketchup.active_model)))
    puts path
  end
end

AKGSketchUpReference.export
